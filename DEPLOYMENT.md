# Deployment Guide

This guide covers deploying quickdraw-chat to production.

The recommended path is the **Deploy workflow** (`.github/workflows/deploy.yml`):
TruffleHog secret scan → Prisma migrations against your database → Docker image
to Artifact Registry → Cloud Run (API), and Vercel (Web) after the same scan, in
parallel with the other three. The workflow defaults to
hosted Postgres over a direct TCP URL; Cloud SQL needs the blocks marked
`Cloud SQL only` in `deploy.yml` re-enabled. Docker Compose self-hosting is
documented as an alternative.

## Table of Contents

- [Environment Variables](#environment-variables)
- [Option 1: Deploy Workflow — Cloud Run (API) + Vercel (Web)](#option-1-deploy-workflow)
- [Option 2: Docker Compose (self-hosted)](#option-2-docker-compose-self-hosted)
- [Hosted dev instance (not production, behind a proxy)](#hosted-dev-instance-not-production-behind-a-proxy)
<!-- ── quickdraw-experimental:start ── -->
- [Boards for everybody](#boards-for-everybody)
<!-- ── quickdraw-experimental:end ── -->
- [Database Setup](#database-setup)
- [Upgrading to quickdraw 5.0](#upgrading-to-quickdraw-50)
- [Health Checks](#health-checks)

---

## Environment Variables

### Required for Production

```bash
# Database
DATABASE_URL=postgresql://user:password@host:5432/dbname

# Auth
JWT_SECRET=your-secure-random-secret-here  # 32+ characters: openssl rand -base64 32
CLIENT_URL=https://your-domain.com         # Frontend URL — CORS + sign-in returns depend on it
API_URL=https://api.your-domain.com        # The API's public URL: OAuth callbacks are {API_URL}/auth/{provider}/callback
ENCRYPTION_KEY=<64-char hex>               # Encrypts stored OAuth tokens at rest: openssl rand -hex 32 (any other shape refuses to boot)

# Server
NODE_ENV=production

# Client (must be prefixed with NEXT_PUBLIC_, set in Vercel)
NEXT_PUBLIC_API_URL=https://api.your-domain.com
# The site's own origin, for social previews' absolute URLs (else the Vercel
# project's production domain, else http://localhost:3000)
NEXT_PUBLIC_SITE_URL=https://your-domain.com
```

> Production hard-blocks: the API **refuses to boot** if `ENABLE_DEV_CREDENTIALS`
> or `ENABLE_MOCK_OAUTH` is set to `true` under any `NODE_ENV` but
> `development` or `test` (unset included), and refuses to boot under those
> without the settings above. These are dev-only flags from `.env.infra` —
> never set them in production environments.
>
> Outside `development` and `test`, the API and the MCP server also refuse to
> start when `SERVICE_DEFAULT_ACCESS` (the rights every signed-in user starts
> with) gives a level above `Read`. `Read` counts only where a method accepts
> it, and there for every row: `documentService:Read` lets every signed-in user
> open any document by its id, private ones too.
>
> `API_URL` is required outside production too, as soon as the web app is not
> on the API's machine: with `CLIENT_URL` (or an `EXTRA_ALLOWED_ORIGINS` entry)
> off localhost and no `API_URL`, the API refuses to boot rather than send
> sign-ins to `http://localhost:<port>`.

### Optional

```bash
# Database connection pool
DB_POOL_MAX=20  # Max connections (default: 20)
DB_POOL_MIN=5   # Min connections (default: 5)

# OAuth (if using: a provider with neither value is left out, and one with
# only its id or only its secret refuses to boot). Register
# {API_URL}/auth/{google,discord,github}/callback with them.
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
DISCORD_CLIENT_ID=...
DISCORD_CLIENT_SECRET=...
GITHUB_CLIENT_ID=...
GITHUB_CLIENT_SECRET=...

# CORS / cookies
EXTRA_ALLOWED_ORIGINS=https://staging.your-domain.com  # comma-separated
COOKIE_DOMAIN=.your-domain.com                          # cross-subdomain sessions

# Proxies in front of the API to trust for the client's IP (the rate limits)
# and protocol: a number of hops, or false. Default 1 in production (and
# for an https API_URL outside it); set it when more than one proxy is in front
TRUST_PROXY=1

# Bootstrap admin: Admin on every service, once a sign-in provider verified
# the address for that user
ADMIN_EMAILS=you@your-domain.com

# Logging
LOG_LEVEL=info  # debug, info, warn, error (above info, no method statistics)

# Traces (docs/observability.md): off without the endpoint
OTEL_EXPORTER_OTLP_ENDPOINT=https://otlp.your-backend.com
OTEL_TRACES_SAMPLER_ARG=0.1  # the share of calls to trace, 0 to 1
```

---

## Option 1: Deploy Workflow

Deploy-on-merge is already live: every push to `main` runs the workflow. You
can also start it by hand from the Actions tab (`workflow_dispatch`), which is
what the inputs below are for. Deploys run from `main` only — `dev` is the
integration branch and has no deploy target.

### 0. Pick a database

Two supported shapes; the workflow defaults to **hosted Postgres**:

- **Hosted Postgres with a direct TCP URL** (Prisma Postgres, Neon, Supabase…):
  free tiers scale to zero, so an idle demo costs ~$0. Use the direct
  `postgres://…?sslmode=require` string (for Prisma Postgres, _not_ the
  `prisma+postgres://` Accelerate URL) as both the `DATABASE_URL` GCP secret
  and the `DATABASE_MIGRATE_URL` GitHub secret. No proxy, no extra flags.
- **Cloud SQL** (~$9+/mo, always-on): re-enable the three blocks marked
  `Cloud SQL only` in `deploy.yml` (`CLOUD_SQL_INSTANCE` env, the proxy step,
  `--set-cloudsql-instances`), create the instance below, and point
  `DATABASE_MIGRATE_URL` at `127.0.0.1:5432` (proxy).

### Cold starts

The API deploys with `--min-instances=0` (see `deploy.yml`), so an idle demo
costs ~$0 — and the first visitor after idle pays a ~5–15s Cloud Run cold
start (`--cpu-boost` softens it). The web UI owns this: after ~2.5s of
connecting it shows a "Warming up the server… (demo budget ☕)" hint
(`useSlowLoadHint` in `apps/web/src/hooks/`). To eliminate cold starts
entirely, set `--min-instances=1` in `deploy.yml` (~$10/mo for an always-warm
instance).

### 1. GCP setup

```bash
gcloud projects create <PROJECT_ID>            # or reuse one
gcloud services enable run.googleapis.com \
  artifactregistry.googleapis.com secretmanager.googleapis.com

# Artifact Registry repo (matches SERVICE_NAME in deploy.yml)
gcloud artifacts repositories create quickdraw-chat \
  --repository-format=docker --location=us-central1

# Cloud SQL only (PostgreSQL 16) — skip for hosted Postgres
gcloud services enable sqladmin.googleapis.com
gcloud sql instances create <INSTANCE_NAME> --database-version=POSTGRES_16 \
  --region=us-central1 --tier=db-f1-micro
gcloud sql databases create quickdraw_chat --instance=<INSTANCE_NAME>
```

Workload Identity Federation + deploy service account (no JSON keys;
`<PROJECT_NUMBER>` from `gcloud projects describe <PROJECT_ID>`):

```bash
gcloud iam workload-identity-pools create github --location=global
gcloud iam workload-identity-pools providers create-oidc github-oidc \
  --location=global --workload-identity-pool=github \
  --issuer-uri="https://token.actions.githubusercontent.com" \
  --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository" \
  --attribute-condition="assertion.repository=='<OWNER>/<REPO>'"

gcloud iam service-accounts create <APP>-deploy
DEPLOY_SA="<APP>-deploy@<PROJECT_ID>.iam.gserviceaccount.com"
gcloud projects add-iam-policy-binding <PROJECT_ID> \
  --member="serviceAccount:$DEPLOY_SA" --role=roles/run.admin --condition=None
gcloud projects add-iam-policy-binding <PROJECT_ID> \
  --member="serviceAccount:$DEPLOY_SA" --role=roles/artifactregistry.writer --condition=None
# Cloud SQL only: also grant roles/cloudsql.client for the migrate proxy

# deploy SA may act as the runtime SA (default compute)
gcloud iam service-accounts add-iam-policy-binding \
  <PROJECT_NUMBER>-compute@developer.gserviceaccount.com \
  --member="serviceAccount:$DEPLOY_SA" --role=roles/iam.serviceAccountUser

# GitHub OIDC may impersonate the deploy SA (this repo only)
gcloud iam service-accounts add-iam-policy-binding "$DEPLOY_SA" \
  --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/projects/<PROJECT_NUMBER>/locations/global/workloadIdentityPools/github/attribute.repository/<OWNER>/<REPO>"

# GCP_WORKLOAD_IDENTITY_PROVIDER GitHub secret value:
#   projects/<PROJECT_NUMBER>/locations/global/workloadIdentityPools/github/providers/github-oidc
```

Secrets (repeat per name in the deploy.yml header; grant the runtime SA read):

```bash
printf '%s' "<value>" | gcloud secrets create JWT_SECRET \
  --data-file=- --replication-policy=automatic
gcloud secrets add-iam-policy-binding JWT_SECRET \
  --member="serviceAccount:<PROJECT_NUMBER>-compute@developer.gserviceaccount.com" \
  --role=roles/secretmanager.secretAccessor
```

### 2. Secrets

**GitHub Secrets** (listed in the header of `.github/workflows/deploy.yml`):
`GCP_PROJECT_ID`, `GCP_WORKLOAD_IDENTITY_PROVIDER`, `GCP_SERVICE_ACCOUNT`,
`DATABASE_MIGRATE_URL`, `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`.

**GCP Secret Manager** (consumed by Cloud Run): `DATABASE_URL`, `JWT_SECRET`,
`ENCRYPTION_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`,
`DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`; for GitHub sign-in,
`GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` too (add them to `deploy-api`'s
`secrets` in `deploy.yml`).

### 3. Placeholders

- `.github/workflows/deploy.yml`: `SERVICE_NAME`, region (+ `CLOUD_SQL_INSTANCE` if using Cloud SQL)
- `apps/api/env.cloudrun.yaml`: `CLIENT_URL`, `API_URL` and `ADMIN_EMAILS`
  (+ optional `EXTRA_ALLOWED_ORIGINS`, `COOKIE_DOMAIN`).
  <!-- ── quickdraw-template:start ── -->
  The file ships the
  template's own deploy (its domains and its admin); `init-fork.sh` swaps
  all three for `example.com` placeholders. A fork made without it (GitHub's
  "Use this template" alone) still names the template's own values: replace
  them before its first deploy, or its `ADMIN_EMAILS` gives the template's
  author Admin there and its sign-ins go nowhere it owns.
  <!-- ── quickdraw-template:end ── -->

### 4. Vercel

- `bunx vercel link --yes --project <name>` once to create the project; org and
  project IDs land in `.vercel/project.json` (→ GitHub secrets).
- Set the project **Root Directory** to `apps/web` — dashboard
  (Settings → Build & Deployment) or API; the CLI cannot set it, and builds
  fail without it (`vercel.json` lives in `apps/web`).
- Set `NEXT_PUBLIC_API_URL` for Production to the API origin, and
  `NEXT_PUBLIC_SITE_URL` to the web app's own origin (the social previews'
  URLs; without it the project's production domain stands in).
  **Do not create it as a "sensitive" env var** (some `vercel env add`
  versions default to sensitive): the deploy workflow builds via
  `vercel pull → vercel build`, and `pull` cannot decrypt sensitive values —
  the bundle silently gets `""` and sockets connect to the page's own origin.
  Verify with `vercel env pull`: the real value must appear.
- Create an API token (Account Settings → Tokens) for the `VERCEL_TOKEN`
  secret.

### 5. Deploy

Merge to `main` and the workflow runs itself. To deploy without a merge, start
the **Deploy** workflow from the Actions tab; its inputs let you run migrations
only or deploy a single side. Every run scans for secrets first, and nothing
deploys unless the scan passes.

### 6. Custom domains (required for cookie sign-in)

Serve web and API from the same parent domain (`app.example.com` +
`app-io.example.com`). The session cookie is SameSite=Lax, which a browser
sends to the API only from a page on the same site: on the raw `vercel.app`
↔ `run.app` pairing (two sites) the web app's socket is never signed in. A
fork that must serve the web from another site passes
`cookie: { sameSite: "none" }` to `createAuthRoutes` (`apps/api/src/auth/index.ts`),
which browsers that block third-party cookies (Safari) still refuse. Either
way the cookie works only from the web app's origins (`CLIENT_URL`,
`EXTRA_ALLOWED_ORIGINS`): a socket, an HTTP call or a REST route such as the
service worker's push renewal answers it 403 from any other page.

- **Vercel**: add the domain to the project (dashboard/API), then
  CNAME `<web-sub>` → `cname.vercel-dns.com` (DNS-only if your DNS proxies).
- **Cloud Run**: verify the apex domain in
  [Search Console](https://search.google.com/search-console) with the same
  Google account as gcloud, then
  `gcloud beta run domain-mappings create --service=<APP>-api --domain=<api-domain> --region=us-central1`
  and CNAME `<api-sub>` → `ghs.googlehosted.com` (DNS-only). Managed cert
  takes ~15–60 min.
- Point `CLIENT_URL` and `API_URL` (`apps/api/env.cloudrun.yaml`; the OAuth
  redirect URIs are `{API_URL}/auth/{provider}/callback`) and
  `NEXT_PUBLIC_API_URL` (Vercel) at these domains, and register the redirect
  URIs with each provider (Google, Discord, GitHub).

---

## Option 2: Docker Compose (self-hosted)

Both apps ship Dockerfiles (`apps/api/Dockerfile`, `apps/web/Dockerfile`):
turbo prunes the workspace, bun installs it and turbo builds it, and the
image that runs is a clean `node:24-alpine` as its `node` user (uid 1000),
with no bun inside and a health check on the port it listens on. The web image refuses to build
without `NEXT_PUBLIC_API_URL`; the API image takes an optional
`BUILD_VERSION`, which `GET /api` answers (the deploy workflow passes the
commit). CI's `images` job builds both on every pull request and starts
them: the API against a migrated database until it answers `/health`, the
web server until it answers `/`. A minimal production compose file adds
the two app services next to the existing postgres service in
`docker-compose.yml`:

```yaml
services:
  api:
    build: { context: ., dockerfile: apps/api/Dockerfile }
    env_file: .env.production
    ports: ["4000:4000"]
    depends_on: [postgres]
  web:
    build:
      context: .
      dockerfile: apps/web/Dockerfile
      # NEXT_PUBLIC_* are baked into the bundle: build arguments, not runtime env
      args:
        NEXT_PUBLIC_API_URL: https://api.your-domain.com
        NEXT_PUBLIC_SITE_URL: https://your-domain.com
    ports: ["3000:3000"]
```

```bash
# 1. Create .env.production with the variables above
# 2. Build and start
docker compose up -d --build
# 3. Run migrations from a checkout (the API image holds no bun or Prisma CLI)
DATABASE_URL=postgresql://... bun run db:migrate:deploy
```

Put a reverse proxy (Caddy/nginx) with TLS in front; WebSockets need
`Upgrade`/`Connection` headers forwarded.

---

## Hosted dev instance (not production, behind a proxy)

A shared development deploy runs with `NODE_ENV=development`, so the
demo-user sign-in can stay on (quickdraw serves it under `development` or
`test` only), on public addresses behind whatever ends its TLS (a tunnel, a
reverse proxy). `pm2.config.cjs` runs both apps there.

<!-- ── quickdraw-template:start ── -->

The template's own is
`https://quickdraw-dev.techtree.gg` with its API at
`https://quickdraw-io-dev.techtree.gg`, behind a Cloudflare tunnel. Its server
looks for a new commit on `dev` every minute and releases it, so no workflow
deploys it.

<!-- ── quickdraw-template:end ── -->

Such a deploy needs:

```bash
NODE_ENV=development                               # the API process only (pm2.config.cjs defaults it); keep it out of the env `next build` runs in
CLIENT_URL=https://dev.your-domain.com             # the web app
API_URL=https://dev-api.your-domain.com            # required (below)
NEXT_PUBLIC_API_URL=https://dev-api.your-domain.com  # the web app's build
ENABLE_MOCK_OAUTH=true                             # the demo-user picker: run bun run db:seed once
# TRUST_PROXY=1                                    # inferred from the https API_URL (below)
# ── quickdraw-experimental:start ──
BOARD_KEYS=on                                      # agents on other machines draw on boards here (below)
# ── quickdraw-experimental:end ──
```

- **`API_URL`** is where every sign-in redirect goes: each provider's
  redirect URI (`{API_URL}/auth/{provider}/callback`) and the demo-user
  picker. It falls back to `http://localhost:<port>` only while every web
  origin is on localhost; with `CLIENT_URL` or an `EXTRA_ALLOWED_ORIGINS`
  entry anywhere else the API refuses to boot without it, in any
  `NODE_ENV`, and says why:
  `API_URL is required: CLIENT_URL is https://dev.your-domain.com, not this
machine, so sign-in redirects would point at http://localhost:4000. Set
API_URL to the API's public URL — refusing to start`. quickdraw's auth
  routes kit also warns about a loopback `publicUrl`: at startup when every
  allowed origin is a public page, and once when a request arrives for
  another host. Without `API_URL` the API refuses to boot first; the kit's
  warnings catch an `API_URL` set to a loopback address.
- **`TRUST_PROXY`**: behind a proxy every request reaches the API from the
  proxy's address. Trusting it gives the rate limits each visitor's own IP
  (from `X-Forwarded-For`) and `req.secure` from `X-Forwarded-Proto`, and
  express-rate-limit stops logging `ERR_ERL_UNEXPECTED_X_FORWARDED_FOR`.
  Unset, it is 1 for an `https:` `API_URL` (the API logs that it inferred
  it) and in production, and off otherwise (local development). Set it to
  the number of proxies in front when there are more (2 for a CDN in front
  of a reverse proxy); a value that is not a number or `false` refuses to
  boot, `true` included (it would believe any client's `X-Forwarded-For`).
- **The login page offers what the API serves**, from the auth routes
  kit's `GET /auth/providers` (`{ providers: [{ id, name, kind }] }`, the
  sign-ins served now): Google, Discord and GitHub once their client id and
  secret are set (register `{API_URL}/auth/{provider}/callback` with each), the
  demo-user picker while `ENABLE_MOCK_OAUTH=true` (never in production),
  and nothing else; with none of them it says no sign-in is configured. No
  `NEXT_PUBLIC_*` flag decides it: the page asks the running API. The list
  is public and never cached, and has a rate limit of its own (60 requests
  a minute per address), apart from the 120 per 15 minutes of `/auth/me`
  and the sign-outs, so loading login pages cannot use up sign-outs.
  <!-- ── quickdraw-game:start ── -->
  The list also names the guest sign-in (`kind: "guest"`), which the game's
  pre-game dialog uses; the login page does not offer it.
  <!-- ── quickdraw-game:end ── -->
  <!-- ── quickdraw-experimental:start ── -->
- **`BOARD_KEYS=on`** lets agents draw on the boards of the quickdraw-ui app from
  other machines. Somebody makes a key on the page of a board, and puts it into
  `.env.local` where their agent runs. It opens their boards and nothing else
  (`.claude/rules/security.md`). Without the setting nobody can make one here. In
  production the API refuses to boot with it.
  <!-- ── quickdraw-experimental:end ── -->

---

<!-- ── quickdraw-experimental:start ── -->

## Boards for everybody

What to know before people who don't know each other draw on boards (`/board`):

- **Anybody who can sign in can make boards,** and nobody counts how many. A board is only there for
  those it's shared with. Everybody else can knock at its address, and learns nothing by that.
- **Whoever may look can also talk in the threads,** and the agents of the others hear that. The
  server tells them whose words they are, and that a board is only about the drawing. An agent
  draws for whoever may draw, and answers the others in words. What it may do on somebody's computer,
  that person decides there. An agent that draws with people you don't know needs no other rights than
  its board tools.
- **In production, no agent comes to a board.** Keys for them are only for development and test sites
  (`BOARD_KEYS`, above).
- **Open boards live in the API's memory,** each with its last 400 strokes, until nobody has been there for
  ten minutes. How many can be open has no limit. One like this app's own pages takes about 2 MB with all
  of these strokes. A full one takes 10 to 30, and none more than about 50. So watch the API's
  memory, and give it more if many people draw at once (`--memory` in `deploy.yml`).
- **One API instance** (`--max-instances=1`), because one server puts the strokes of a board in order.
  During a deploy there are two for a while, and [boards know that](#a-deploy-while-people-draw).
- **The row of a full board has about a million letters,** and 5 million at most. Its threads come on top.
  Nothing deletes an old board by itself.
- **Names are on one line,** also those from Google, Discord and GitHub. That says nothing about who
  somebody is: people choose their own.

`.claude/rules/security.md` has who may do what, and all the limits.

### A deploy while people draw

Nobody has to do anything for it. On Cloud Run, the older server goes on beside the new one as long as
somebody has a page open that is connected to it, up to an hour (`--timeout=3600`), because an
[open WebSocket is a request that still runs](https://docs.cloud.google.com/run/docs/triggering/websockets).
Whoever opens or loads a page comes to the new one.

- **As long as both know the same words,** each of them takes over what the other one has written, and
  nobody notices anything.
- **When the new one has drawn something that the older one can't read,** the older one leaves that board
  alone from then on. Whoever is still connected to it reads "A newer version has drawn this board. Load this
  page again.", and with that they come to the new server. If something that they have drawn didn't get
  through, they read to leave the page open instead: it goes to the new server as soon as their connection to
  the older one has ended. An agent is told to call again in a minute.
- **At most five seconds can get lost,** when both draw on the same board right then: what the older server
  had taken and not stored yet. Its log says which strokes these were ("A newer server has this board").

**Once, everybody has to go before the new one comes:** when boards are on your server already, and it still
has quickdraw-ui 2026.12.2 or older. Those versions don't look whether a board is newer than they are. They
take out every box that has an arrow or curly quotes in its name, with all that is in it, and store the board
without it. The first version of this app that is safe has 0.3.0 (2026.12.3) or a later one. So:

1. **Copy the table `boards`,** or the whole database.
2. **Stop every older server.** On Cloud Run, that's `gcloud run services update <SERVICE_NAME> --scaling=0`.
   Who is connected then can go on for up to an hour. So wait until no instance runs any more.
3. **Deploy the new version,** and start the service again with `--scaling=auto`.
4. **Don't go back to an older version** once somebody has drawn on a board with the new one. If you have to,
   take the copy of the boards with you.

Whoever still has a board open from before loads it again. Until then, their page doesn't show a box with such
a name. The board itself has it all the same.

With Docker Compose or PM2, as on a [test site](#hosted-dev-instance-not-production-behind-a-proxy), one
server ends before the next one starts. So there's nothing to stop, and only the first and the last step are
left.

<!-- ── quickdraw-experimental:end ── -->

---

## Database Setup

Schema changes always go through migrations (`bun run db:migrate` in dev,
committed to `packages/db/prisma/migrations/` — CI fails on drift):

```bash
# Production: apply pending migrations (the deploy workflow does this)
cd packages/db && DATABASE_URL=... bunx prisma migrate deploy
```

Optionally seed demo data on a fresh non-production instance with
`bun run db:seed` (idempotent; creates the demo users the mock OAuth picker
uses in dev).

---

## Upgrading to quickdraw 5.0

A 4.x app's code moves with `@fitzzero/quickdraw-codemod`
(`bunx @fitzzero/quickdraw-codemod v5 .`) and its guide, `MIGRATION.md`, in
the package and at the root of [quickdraw's repository](https://github.com/fitzzero/quickdraw).
A 4.x database takes this repo's migrations (`packages/db/prisma/migrations`):
`auth_route_sessions` ends every session, and after `user_email_verified` an
`ADMIN_EMAILS` admin holds Admin again once a sign-in provider has verified
their address.

Neither the migrations nor `MIGRATION.md` check the accounts 4.x linked: it
linked a sign-in to the user holding its address whether or not the provider
verified it. Once, before the admins sign in again:

1. Check which provider accounts can sign in to each `ADMIN_EMAILS` user,
   and delete any that is not the admin's own:

   ```sql
   SELECT u.id AS user_id, u.email, a.id AS account_id, a.provider,
          a.provider_account_id, a.created_at
   FROM users u JOIN accounts a ON a.user_id = u.id
   WHERE lower(u.email) IN ('you@your-domain.com');
   -- DELETE FROM accounts WHERE id = '<account_id>';
   ```

2. Have each admin sign in with a provider that verifies their address. If
   the sign-in is refused (the log says "its verified email is held by a
   user no provider verified it for"), another user claimed the address
   unverified: give that user another address, or delete it, then sign in
   again:

   ```sql
   UPDATE users SET email = id || '@unclaimed.local' WHERE id = '<user_id>';
   ```

---

## Health Checks

- API: `GET /health` → `{ "status": "ok", ... }` (the image's HEALTHCHECK
  and CI's `images` job; Cloud Run's startup probe only opens a TCP
  connection to port 8080)
- Web: Next.js standalone server responds on `/`

Logs are JSON with GCP severity fields in production (`LOG_LEVEL` to tune),
so Cloud Logging picks them up natively.

The API logs each method's p50, p95 and reply size once a minute, and sends
traces to an OpenTelemetry backend when `OTEL_EXPORTER_OTLP_ENDPOINT` is set.
[docs/observability.md](docs/observability.md) says how to find what is slow
with them. It records no OpenTelemetry metrics: for those, pass
`onCall: otelOnCall({ meter })` to `qd.createServer`, without a `tracer`,
which would draw every call twice.
