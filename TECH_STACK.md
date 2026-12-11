# Technology Stack & Server Setup

**Status:** Phase 1 (back-office foundation), 10 Dec 2026.
**For:** developers and the person who will run the platform on a server.
**Related:** [PROJECT_PLAN.md](PROJECT_PLAN.md) (roadmap) · [README.md](README.md) (local development) · [TESTING.md](TESTING.md) (test checklist)

The platform is two TypeScript apps (a NestJS API and a Next.js back office). They sit behind Keycloak for sign-in and run with PostgreSQL, Redis and S3-compatible storage. Everything runs in Docker: `docker-compose.yml` for local development, and `deploy/docker-compose.prod.yml` for a server.

---

## 1. Architecture at a glance

```mermaid
flowchart LR
  B[Staff browser] -->|HTTPS| C[Caddy<br/>TLS + reverse proxy]
  C -->|backoffice.example.ae| A[Admin app<br/>Next.js]
  C -->|auth.example.ae| K[Keycloak<br/>staff sign-in]
  A -->|/api/* proxied| API[API<br/>NestJS]
  API --> PG[(PostgreSQL)]
  K --> PG
  API --> R[(Redis<br/>sessions + queues)]
  API --> S3[(S3 storage<br/>files)]
  API -->|token exchange,<br/>user admin| K
  API -->|BullMQ worker| M[SMTP<br/>email]
  K --> M
```

- The browser talks to two hostnames only: the back office and Keycloak.
- The back office proxies `/api/*` to the API, so the session cookie is first-party and no CORS is needed.
- The API is the only component that touches the database, Redis and file storage.

---

## 2. Stack by layer

### 2.1 Back-office web app (`apps/admin`)

| Technology | Version | Used for |
| --- | --- | --- |
| Next.js (App Router) | 16.5.1 | Pages, routing, the `/api` proxy, production standalone server |
| React | 19.3.1 | UI |
| TypeScript | 5.9.3 | Type safety |
| Tailwind CSS | 4.3.5 | Styling; black-and-white design tokens in `src/app/globals.css` |
| Radix UI (`radix-ui`) | 1.8.4 | Accessible primitives (dialogs, menus, selects, tabs) behind shadcn-style components |
| TanStack Query | 5.108.7 | Data fetching, caching, refetching |
| TanStack Table | 8.21.3 | Server-paginated data tables |
| React Hook Form + Zod | 7.93.0 / 4.6.7 | Forms and validation |
| next-intl | 4.17.2 | English and Arabic text, right-to-left layout, Dubai time zone |
| next-themes | 0.4.6 | Light and dark mode |
| cmdk | 1.1.1 | ⌘K command menu |
| sonner | 2.0.8 | Toast messages |
| lucide-react | 0.577.0 | Icons |
| Fonts | Inter, IBM Plex Sans Arabic | Latin and Arabic type (via `next/font`) |

### 2.2 API (`apps/api`)

| Technology | Version | Used for |
| --- | --- | --- |
| Node.js | 24 (LTS) | Runtime |
| NestJS | 11.2.12 | Modular monolith: modules, guards, validation, dependency injection |
| Prisma ORM | 6.19.3 | Schema, migrations, typed database access |
| class-validator / class-transformer | 0.14.4 / 0.5.1 | Request validation (DTOs) |
| Zod | 4.6.7 | Environment-variable validation at start-up |
| jose | 5.10.0 | Verifying Keycloak ID tokens (JWKS) |
| ioredis | 5.11.1 | Redis client (sessions, login state) |
| BullMQ | 5.81.6 | Background jobs (email queue with retries) |
| Nodemailer | 7.0.13 | Sending email over SMTP |
| AWS SDK v3 (S3) | 3.1188.0 | File storage on S3 or any S3-compatible store |
| helmet, cookie-parser | 8.3.1 / 1.4.7 | Security headers, cookies |
| Jest + ts-jest | 30.5.2 / 29.4.15 | Unit tests |

### 2.3 Platform services

| Service | Image / version | Used for | Local | Production |
| --- | --- | --- | --- | --- |
| PostgreSQL | `postgres:16-alpine` (16.15) | App database `swb` and Keycloak database `keycloak` | Container | Container or managed (AWS RDS / Azure Database for PostgreSQL) |
| Redis | `redis:8-alpine` (8.10) | Sessions, login state, BullMQ queues | Container | Container (password-protected) or managed (ElastiCache) |
| Keycloak | `quay.io/keycloak/keycloak:26.8` (26.8.2) | Staff sign-in (OIDC), password policy, brute-force protection, two-step sign-in, invite/reset emails | `start-dev` | `start` behind the proxy |
| S3 storage | SeaweedFS (local) · AWS S3 (server) | Uploaded files (profile photos now; KYC documents later) | SeaweedFS container | AWS S3 `me-central-1`, or any S3-compatible store |
| SMTP | Mailpit (local) · SES / Microsoft 365 (server) | Outgoing email | Mailpit catches everything | Real provider with login and TLS |
| Caddy | `caddy:2` | HTTPS certificates (Let's Encrypt), reverse proxy, security headers | — | Container |

### 2.4 Tooling

| Tool | Version | Used for |
| --- | --- | --- |
| pnpm workspaces | 10.34.9 (via Corepack) | Monorepo package management (`apps/*`) |
| Turborepo | 2.11.14 | Running build, typecheck and test across apps |
| Docker / Docker Compose | Docker 28, Compose v2 | Local and production runtime |

---

## 3. Repository map

```
apps/api/                NestJS API
  Dockerfile             development image (hot reload)
  Dockerfile.prod        production image
  prisma/                schema.prisma, migrations/, seed.ts
apps/admin/              Next.js back office
  Dockerfile             development image
  Dockerfile.prod        production image (standalone output)
  messages/              en.json, ar.json
docker/                  local-development config (Keycloak realm + theme, Postgres init, SeaweedFS)
deploy/                  production config
  docker-compose.prod.yml
  Caddyfile
  .env.production.example
  keycloak/realm-staff.json   production realm (values come from environment variables)
docker-compose.yml       local-development stack
```

---

## 4. Configuration reference

Production values go in `deploy/.env.production` (copied from `deploy/.env.production.example`). The production Compose file builds the internal URLs (`DATABASE_URL`, `REDIS_URL`, `ADMIN_URL`, `KEYCLOAK_PUBLIC_URL`) from these values.

| Variable | Used by | Example | Notes |
| --- | --- | --- | --- |
| `ADMIN_DOMAIN` | Caddy, API, Keycloak | `backoffice.example.ae` | Back-office hostname |
| `AUTH_DOMAIN` | Caddy, API, Keycloak | `auth.example.ae` | Keycloak hostname |
| `KEYCLOAK_ADMIN_ALLOWED_IPS` | Caddy | `203.0.113.10/32` | Who may open the Keycloak admin console (space-separated) |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | Postgres, API, Keycloak | `swb` / *secret* / `swb` | |
| `REDIS_PASSWORD` | Redis, API | *secret* | |
| `KEYCLOAK_ADMIN_USER` / `KEYCLOAK_ADMIN_PASSWORD` | Keycloak | `kcadmin` / *secret* | Keycloak master administrator |
| `KEYCLOAK_REALM` | API, admin | `staff` | |
| `KEYCLOAK_CLIENT_ID` / `KEYCLOAK_CLIENT_SECRET` | API, Keycloak | `backoffice` / *secret* | The back office's login client |
| `KEYCLOAK_SERVICE_CLIENT_ID` / `KEYCLOAK_SERVICE_CLIENT_SECRET` | API, Keycloak | `backoffice-service` / *secret* | The API's user-management account |
| `BOOTSTRAP_ADMIN_EMAIL` / `BOOTSTRAP_ADMIN_PASSWORD` | Keycloak, API seed | `it.admin@example.ae` / *temporary* | First super admin; the password must be changed at first sign-in |
| `SESSION_TTL_HOURS` | API | `8` | Idle timeout; sessions also end 24 h after sign-in |
| `COOKIE_SECURE` | API | `true` | Must be `true` behind HTTPS |
| `S3_ENDPOINT` | API | *(empty for AWS)* | Set only for a non-AWS, S3-compatible store |
| `S3_REGION` / `S3_BUCKET` | API | `me-central-1` / `swb-backoffice-files` | Keep data in a UAE region |
| `S3_ACCESS_KEY` / `S3_SECRET_KEY` | API | *secret* | IAM user limited to this bucket |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_SECURE` | API, Keycloak | `email-smtp.me-central-1.amazonaws.com` / `587` / `false` | `SMTP_SECURE=true` only for port 465 |
| `SMTP_USER` / `SMTP_PASSWORD` | API, Keycloak | *secret* | |
| `SMTP_FROM_ADDRESS` / `MAIL_FROM` | Keycloak / API | `no-reply@example.ae` | Use a domain with SPF, DKIM and DMARC set up |

**Baked in at build time (admin app):** `API_INTERNAL_URL` and `NEXT_PUBLIC_KEYCLOAK_ACCOUNT_URL`. The production Compose file passes them as build arguments, so rebuild the admin image if they change.

**Keycloak realm:** `deploy/keycloak/realm-staff.json` is imported once, on the first start, with `${VARIABLE}` values filled from the environment. Later changes (for example a new client secret) are made in the Keycloak admin console. Changing the file alone does nothing once the realm exists.

---

## 5. Deploying to a server

### 5.1 Recommended start: one Linux server with Docker Compose

Good for UAT, a pilot and early production. Everything runs on one VM, and Caddy handles HTTPS.

**Server size (pilot):** 4 vCPU, 8 GB RAM, 80 GB SSD, Ubuntu 24.04 LTS, in a UAE region (AWS `me-central-1`, Azure UAE North, or a local UAE provider).

**Before you start, have ready:**
- Two DNS A records pointing to the server's public IP, for example `backoffice.example.ae` and `auth.example.ae`.
- An S3 bucket and an IAM access key limited to that bucket, or another S3-compatible store.
- SMTP credentials and a sender domain with SPF, DKIM and DMARC.
- Your office or VPN IP, to restrict the Keycloak admin console.

**Step 1: prepare the server**

```bash
sudo apt update && sudo apt -y upgrade
curl -fsSL https://get.docker.com | sudo sh         # Docker Engine + Compose plugin
sudo usermod -aG docker $USER && newgrp docker
sudo ufw allow OpenSSH && sudo ufw allow 80/tcp && sudo ufw allow 443/tcp && sudo ufw enable
```

**Step 2: get the code**

```bash
git clone <your-repository-url> /opt/swb && cd /opt/swb/deploy
```

**Step 3: configure**

```bash
cp .env.production.example .env.production
nano .env.production            # fill every CHANGE_ME; generate secrets with: openssl rand -base64 36
chmod 600 .env.production
```

**Step 4: build and start**

```bash
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
docker compose -f docker-compose.prod.yml --env-file .env.production ps
```

The first start takes a few minutes while Keycloak creates its database and imports the realm. The API applies database migrations and seeds roles and permissions automatically on every start.

**Step 5: first sign-in**

1. Open `https://backoffice.example.ae` and sign in with `BOOTSTRAP_ADMIN_EMAIL` and `BOOTSTRAP_ADMIN_PASSWORD`.
2. Keycloak asks for a new password.
3. Open **My profile → Manage sign-in security** and set up two-step sign-in.
4. Invite the real staff from **Staff users**.

**Step 6: check it**

```bash
docker compose -f docker-compose.prod.yml --env-file .env.production exec api \
  node -e "fetch('http://localhost:4000/api/health').then(r=>r.text()).then(console.log)"
# {"status":"ok","database":"up","redis":"up"}
```

Then run the main flows in [TESTING.md](TESTING.md) on the server: sign-in, invite (the email arrives), roles and the audit log.

### 5.2 Updating to a new version

```bash
cd /opt/swb && git pull
cd deploy && docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
```

Database migrations run automatically when the API starts. Expect about a minute of downtime while containers restart; zero-downtime deploys come with the managed-cloud setup in 5.4.

### 5.3 Day-to-day operations

| Task | How |
| --- | --- |
| Logs | `docker compose -f docker-compose.prod.yml logs -f api` (or `admin`, `keycloak`, `caddy`) |
| Restart one service | `docker compose -f docker-compose.prod.yml restart api` |
| Database backup (app + Keycloak) | `docker compose -f docker-compose.prod.yml exec -T postgres pg_dumpall -U swb \| gzip > /var/backups/swb/db-$(date +%F).sql.gz`. Run it nightly from cron and copy it off the server, for example to an S3 bucket with versioning. |
| File backup | Turn on versioning (and replication if needed) on the S3 bucket |
| Restore a database | `gunzip -c db-YYYY-MM-DD.sql.gz \| docker compose -f docker-compose.prod.yml exec -T postgres psql -U swb -d postgres`, on an empty database volume |
| Renew certificates | Automatic (Caddy) |
| Rotate a secret | Change it in Keycloak (admin console → Clients → Credentials) **and** in `.env.production`, then `up -d` |
| Add a staff administrator | Back office → Staff users → Invite, with the System Administrator role |

### 5.4 Scaling up: managed cloud services

When usage grows, or for production go-live, move the stateful parts to managed services. The application images stay the same: remove the matching service from `docker-compose.prod.yml` and point the variables at the managed endpoint.

| Component | AWS (`me-central-1`, UAE) | Azure (UAE North) |
| --- | --- | --- |
| API + admin containers | ECS Fargate, behind an Application Load Balancer | Azure Container Apps |
| Keycloak | ECS Fargate (2 tasks) | Azure Container Apps |
| PostgreSQL | RDS for PostgreSQL 16, Multi-AZ | Azure Database for PostgreSQL Flexible Server |
| Redis | ElastiCache for Redis | Azure Cache for Redis |
| Files | S3 (versioning, KMS encryption) | Blob Storage (an S3 gateway, or swap in the Azure SDK) |
| Email | SES | Azure Communication Services / Microsoft 365 |
| TLS + routing | ALB + ACM certificates (replaces Caddy) | Container Apps ingress / Front Door |
| Secrets | Secrets Manager | Key Vault |
| Images | ECR | Azure Container Registry |
| Logs and metrics | CloudWatch | Azure Monitor |

### 5.5 Security checklist before go-live

- [ ] Every `CHANGE_ME` replaced with a long random secret; `.env.production` has `chmod 600` and is not committed.
- [ ] `COOKIE_SECURE=true`. The production realm keeps `sslRequired: external`; the local `none` setting and the `keycloak-setup` service exist only in development.
- [ ] Keycloak admin console limited to office/VPN IPs (`KEYCLOAK_ADMIN_ALLOWED_IPS`).
- [ ] Bootstrap admin password changed, and two-step sign-in on for every administrator.
- [ ] Only ports 22, 80 and 443 open; SSH by key only.
- [ ] Nightly database backups copied off the server, and one restore tested.
- [ ] S3 bucket private, with versioning and encryption on.
- [ ] SPF, DKIM and DMARC set up for the sender domain.
- [ ] Penetration test (VAPT) before real customer data arrives (plan Phase 9).

---

## 6. What has been verified

| Item | Verified |
| --- | --- |
| Local stack (`docker compose up --build`) | Yes. End-to-end browser test of all Phase 1 flows passes, with no console errors or failed requests. |
| API unit tests and type checks (both apps) | Yes. 15 tests pass. |
| Production builds (`nest build`, `next build` standalone) | Yes |
| Production Docker images (`Dockerfile.prod`) | Yes, built and started locally (see note below) |
| `deploy/docker-compose.prod.yml` syntax | Yes (`docker compose config`) |
| Production realm with `${VARIABLE}` values | Yes. Imported into a test Keycloak 26.8; domain, secrets, admin user and SMTP filled in correctly. |
| Full production stack on a real server with HTTPS | **Not yet.** Do this on the first UAT server using section 5.1. |

---

## 7. Known gaps to close before or during go-live

| Gap | Plan |
| --- | --- |
| No CI/CD pipeline | GitHub Actions: lint, typecheck, test, build images, push to a registry, deploy (plan Phase 1 infrastructure work) |
| Images are built on the server | Build in CI and push to ECR/ACR; the server only pulls |
| Audit log shows a proxy IP, not the user's IP | Forward and trust `X-Forwarded-For` through Caddy → Next.js → API, and verify on the server |
| No central logs, metrics or alerts | OpenTelemetry → Grafana or CloudWatch; alert on health-check failures and the email queue |
| No virus scan on uploads | Add ClamAV before KYC document uploads (Phase 3) |
| Tenant isolation is enforced in the application only | Multi-tenant was chosen. Phase 2 scopes every query by tenant id in the API. Add PostgreSQL row-level security as a second safeguard before go-live. |
| Keycloak runs one instance | Two instances with a shared cache for high availability (managed setup, 5.4) |
