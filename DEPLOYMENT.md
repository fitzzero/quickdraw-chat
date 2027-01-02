# Deployment Guide

This guide covers deploying quickdraw-starter to production.

There are three ways, and each stands here to its end:

1. **Google Cloud for both apps,** by the Deploy workflow
   (`.github/workflows/deploy.yml`): TruffleHog secret scan → Prisma migrations
   against your database → the API's Docker image to Artifact Registry and Cloud
   Run → the web app's image, the same way. Or the web app goes to
   [Cloudflare](#the-web-app-on-cloudflare) instead.
2. **Docker Compose** on a server of your own.
3. **A server of your own that fetches the branch,** builds it and runs it with pm2.

**Nothing deploys until you say where.** In a new app, a merge into `main` starts
the workflow, and it is green and deploys nothing. Option 1 says how to switch it on.

## Table of Contents

- [Environment Variables](#environment-variables)
- [Option 1: Google Cloud for both apps](#option-1-google-cloud-for-both-apps)
  - [The web app on Cloudflare](#the-web-app-on-cloudflare)
- [Option 2: Docker Compose (self-hosted)](#option-2-docker-compose-self-hosted)
- [Option 3: A server of your own that fetches the branch](#option-3-a-server-of-your-own-that-fetches-the-branch)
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

# Web app (NEXT_PUBLIC_*): baked in when it is built, so they have to be there then.
# The Deploy workflow takes both from API_URL and CLIENT_URL
NEXT_PUBLIC_API_URL=https://api.your-domain.com
# The site's own origin. Without it, a shared link has no picture, because its
# address then says http://localhost:3000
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
# How long one query may take, in milliseconds (default: 20000, from 1000 to 3600000).
# See "When the database goes silent"
DB_QUERY_TIMEOUT_MS=20000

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

## Option 1: Google Cloud for both apps

Every push to `main` runs the Deploy workflow. What it deploys, you say with two
**repository variables** (Settings → Secrets and variables → Actions → Variables):

| Variable     | Value        | What it switches on                                                     |
| ------------ | ------------ | ----------------------------------------------------------------------- |
| `DEPLOY_API` | `cloud-run`  | the database's migrations, and after them the API                       |
| `DEPLOY_WEB` | `cloud-run`  | the web app, once the API is live                                       |
|              | `cloudflare` | the same web app [on Cloudflare](#the-web-app-on-cloudflare), also then |

Without one of them, that part is left out, and the run's summary says so. With a
name that the workflow doesn't know, the run is red and deploys nothing. Set them last:
that's step 5 below.

**The web app goes live after the API, and not at all when the API's deploy or a
migration has failed.** For some minutes, the old page then talks to the new API. That
works because contracts only get more: what the page before asks for has to stay
there until the next release.

You can also start it by hand from the Actions tab (`workflow_dispatch`), which is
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

### When the database goes silent

A database that is down refuses a query at once. But a line to it can also go dead
without anybody saying so, for example when a proxy in between drops it. Then a query
fails after `DB_QUERY_TIMEOUT_MS`, and the caller hears `TIMEOUT`. New connections work
as soon as the database does, without a restart.

- **20 seconds fit the longest query of the app.** The delete of a chat or an account
  may take 20 seconds in all, and one query can need all of that. A caller hears
  `TIMEOUT` after 30 seconds, so more than that helps nobody who waits.
- **With less, a slow query fails too,** also when the database is well. A transaction
  that rests for longer than this is ended by the database.
- **A write that says `TIMEOUT` may be stored all the same.** Look before you do it again.
  It says that as well when the line breaks before the limit.
- **The database stops a query a moment after the API has given it up**
  (`statement_timeout`), so a slow one doesn't go on there.
- **The database lets go after a minute of a dead connection that rests,** and not after
  two hours. Otherwise it would have no room for new ones after a few silences. One that
  works on something, or waits for a lock, notices later. A proxy that answers for the dead
  side hides it from the database. Then `idle_session_timeout` helps (PostgreSQL 14), or
  `pg_terminate_backend`.
- **It needs PostgreSQL 12 or later.** The API gives each connection settings that an older
  one doesn't know (`tcp_user_timeout`), and then gets no connection at all.
- **Behind a pooler in transaction mode,** such as PgBouncer, these settings land on a
  connection that others get next, and a query of the API may run on one without them. Then
  rows can stay locked after a silence. Set the limit for the role there:
  `ALTER ROLE app SET idle_in_transaction_session_timeout = '20s'`.
- **The log says why there was no answer,** once a minute for each reason:
  `[PG] The database gave no answer: Query read timeout` after a silence, or what broke the
  line.
- **Migrations have no limit,** because Prisma's own program runs them. A query of the
  seed may take ten minutes, unless you set the variable. Behind a pooler in transaction
  mode this isn't so: the API's `statement_timeout` stays on a connection there, and a
  migration can get that one next. Give migrations the database's direct address
  (`DATABASE_MIGRATE_URL`).
- **`query_timeout` in the pool alone loses data.** If you make a pool of your own, read
  "When the database goes silent" in `.claude/rules/database-patterns.md` first.

The API refuses to boot with a value that it can't read.

### Cold starts

The API deploys with `--min-instances=0` (see `deploy.yml`), so an idle demo
costs ~$0 — and the first visitor after idle pays a ~5–15s Cloud Run cold
start (`--cpu-boost` softens it). The web UI owns this: after ~2.5s of
connecting it shows a "Warming up the server… (demo budget ☕)" hint
(`useSlowLoadHint` in `apps/web/src/hooks/`). To eliminate cold starts
entirely, set `--min-instances=1` in `deploy.yml` (~$10/mo for an always-warm
instance).

The web app deploys with `--min-instances=0` as well. The first visitor after a quiet
hour waits for its server with an empty window, because the page that could say
something isn't there yet. `--min-instances=1` at `deploy-web` ends that, too. It has
no state, so up to four run beside each other (`--max-instances`).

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
gcloud sql databases create quickdraw_starter --instance=<INSTANCE_NAME>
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
`DATABASE_MIGRATE_URL`. (Two others for [Cloudflare](#the-web-app-on-cloudflare).)

**GitHub variables** the web app is built with, if you use what they're for. They are
no secrets, because every browser gets them: `NEXT_PUBLIC_VAPID_PUBLIC_KEY`
([docs/pwa.md](docs/pwa.md)).

<!-- ── quickdraw-game:start ── -->

And `NEXT_PUBLIC_DISCORD_CLIENT_ID`, for the game inside of Discord.

<!-- ── quickdraw-game:end ── -->

**GCP Secret Manager** (consumed by Cloud Run): `DATABASE_URL`, `JWT_SECRET`,
`ENCRYPTION_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`,
`DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`; for GitHub sign-in,
`GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` too (add them to `deploy-api`'s
`secrets` in `deploy.yml`).

For notifications ([docs/pwa.md](docs/pwa.md)), `VAPID_PRIVATE_KEY` too: add
`VAPID_PRIVATE_KEY=VAPID_PRIVATE_KEY:latest` to the same `secrets`. The other two,
`VAPID_PUBLIC_KEY` and `VAPID_SUBJECT`, go into `apps/api/env.cloudrun.yaml`. Set all
three or none: with only some of them the API refuses to start.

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

  The web app is built with the same `CLIENT_URL` and `API_URL`, so each address
  stands in one place. `deploy-web` stops while one of them is missing or is still
  such a placeholder.

### 4. Custom domains (required for cookie sign-in)

Serve web and API from the same parent domain (`app.example.com` +
`app-io.example.com`). The session cookie is SameSite=Lax, which a browser
sends to the API only from a page on the same site, and two addresses at
`run.app` are two sites: there, the web app's socket is never signed in.
`defineApp` has no setting for that, and a cookie for other sites wouldn't help in
browsers that block third-party cookies (Safari). The cookie works only from the web app's
origins (`CLIENT_URL`,
`EXTRA_ALLOWED_ORIGINS`): a socket, an HTTP call or a REST route such as the
service worker's push renewal answers it 403 from any other page.

1. Verify the apex domain in
   [Search Console](https://search.google.com/search-console) with the same
   Google account as gcloud.
2. Point `CLIENT_URL` and `API_URL` (`apps/api/env.cloudrun.yaml`) at the two
   domains, and register the redirect URIs `{API_URL}/auth/{provider}/callback`
   with each provider (Google, Discord, GitHub).
3. Map each domain to its service. That one has to be there, so this comes after the
   first deploy (step 5):

   ```bash
   gcloud beta run domain-mappings create --service=<APP>-api \
     --domain=<api-domain> --region=us-central1
   gcloud beta run domain-mappings create --service=<APP>-web \
     --domain=<web-domain> --region=us-central1
   ```

4. Make the DNS records that each command prints: for a subdomain, a CNAME to
   `ghs.googlehosted.com` (DNS-only if your DNS proxies). The managed certificates
   take ~15–60 min.
   <!-- ── quickdraw-experimental:start ── -->
   Until the web app's domain leads there, the workflow's last job, "Look at
   production", is red: it asks at `CLIENT_URL`. Run it again afterwards.
   <!-- ── quickdraw-experimental:end ── -->

### 5. Deploy

Switch it on:

```bash
gh variable set DEPLOY_API --body cloud-run
gh variable set DEPLOY_WEB --body cloud-run
```

From now on, a merge into `main` deploys both. To deploy without a merge, start
the **Deploy** workflow from the Actions tab; its inputs let you run migrations
only or deploy a single side. Every run scans for secrets first, and nothing
deploys unless the scan passes.

<!-- ── quickdraw-experimental:start ── -->

In the end, the workflow looks at production itself: it loads every page of both web
apps, with every script, and is red when something isn't as it should be. The same from
your computer, which only reads:

```bash
bun run --cwd apps/web-experimental served https://your-domain.com https://api.your-domain.com
```

<!-- ── quickdraw-experimental:end ── -->

### 6. Go back to the version before

Cloud Run keeps the earlier versions. This takes seconds, and builds nothing:

```bash
gcloud run revisions list --service=<APP>-web --region=us-central1
gcloud run services update-traffic <APP>-web --region=us-central1 \
  --to-revisions=<REVISION>=100
```

- **The web app first, then the API** (`<APP>-api`), if both have to go back. A new
  page with an old API is what a deploy avoids, too.
- **The database stays as it is.** No migration is undone, so the API before has to
  get along with the new tables.
  <!-- ── quickdraw-experimental:start ── -->
- **A board that the newer version has drawn** can have something on it that the one before
  can't read. That one leaves it alone, and nobody draws there until a newer version is back.
  But one with quickdraw-ui 2026.12.2 or older [damages it](#a-deploy-while-people-draw).
  <!-- ── quickdraw-experimental:end ── -->
- **From then on, no deploy goes live by itself.** The next one only makes a new
  version, and visitors stay on this one. Once that is right again:

  ```bash
  gcloud run services update-traffic <APP>-web --region=us-central1 --to-latest
  ```

### The web app on Cloudflare

With `DEPLOY_WEB` = `cloudflare`, the same workflow brings the web app to
[Cloudflare Workers](https://developers.cloudflare.com/workers/) instead of Cloud Run.

<!-- ── quickdraw-experimental:start ── -->

Both web apps are there, at the same addresses.

<!-- ── quickdraw-experimental:end ── -->

It comes from a place close to whoever opens it, and nobody waits until a server has
started. The API stays where it is: on Cloud Run, as above, or on a server of your own
(then leave `DEPLOY_API` unset).

**What it costs:** nothing, up to 100,000 requests a day. After that, Cloudflare answers with
an error until midnight (UTC). Of the 35 or so requests of a first visit, one or two count:
only the pages and the service worker. All other files are free. But the free plan also
gives each request only 10 ms of computing.

<!-- ── quickdraw-experimental:start ── -->

A page of the app that everybody gets needs about one.

<!-- ── quickdraw-experimental:end ── -->

A page that Next.js only draws when somebody asks for it, such as that of a chat, needs
some 25, and then Cloudflare may answer with its error 1102. So if many people use those,
take the paid plan ($5 a month, in December 2026), and deploy once more after that.

#### 1. Once, in Cloudflare and GitHub

1. **The domain** has to be in your Cloudflare account, with its DNS. The certificate for
   the domain and for one name in front of it (`app.your-domain.com`) is there by itself.
   One more level (`app.dev.your-domain.com`) needs a paid one.
2. **Open "Workers & Pages"** in the dashboard once. That gives the account a name at
   `workers.dev`, where each version gets an address of its own.
3. **Make a token** (My profile → API tokens → Create token → Custom token) with these
   rights:

   | Where   | What             | Right |                                                  |
   | ------- | ---------------- | ----- | ------------------------------------------------ |
   | Account | Workers Scripts  | Edit  | the app and its files                            |
   | Account | Account Settings | Read  | the account's name                               |
   | Zone    | Workers Routes   | Edit  | the site's address. For this one domain, no more |

4. **Give GitHub both secrets:**

   ```bash
   gh secret set CLOUDFLARE_API_TOKEN
   gh secret set CLOUDFLARE_ACCOUNT_ID   # in the dashboard's address: dash.cloudflare.com/<this>
   ```

5. **Say what it's called:** `name` in `apps/web-cloudflare/wrangler.jsonc`. Each app in the
   account needs its own, or one writes over the other. And set `CLIENT_URL` and `API_URL` as
   in [step 3](#3-placeholders) above. The site's address stands nowhere else: each deploy
   takes it from there. It also writes it into the version's message, and stops when the
   live version belongs to another address.

#### 2. The first deploy, and a look at it

```bash
gh variable set DEPLOY_WEB --body cloudflare
```

From the next merge into `main` on, or when you start the workflow by hand, the web app
goes there. Before it builds anything, the workflow looks at the token, and says in words
which right is missing.

**This takes no address away from anybody.** As long as the site's DNS record leads
elsewhere, visitors get what is there. The new version has an address of its own, and the
run's summary names it:

```
https://<version>-<name>.<your account>.workers.dev
```

There you see every page, on any device. **What you can't try there is signing in,** and
with it all that comes live from the API: that one only lets in `CLIENT_URL` and
`EXTRA_ALLOWED_ORIGINS`.

<!-- ── quickdraw-experimental:start ── -->

The workflow's last job loads every page and script from there, and then says that the
site's address doesn't lead there yet. That's no error.

<!-- ── quickdraw-experimental:end ── -->

If the record goes through Cloudflare already (its cloud is orange), the first deploy is
live at once.

#### 3. The site's address

In Cloudflare's dashboard, at your domain → DNS → Records:

- **The site's record:** edit it, switch "Proxy status" on ("Proxied", the orange cloud),
  and save. What it points to can stay, because the Worker answers everything before
  anybody gets there. Within five minutes, all visitors have the new site.
- **To go back,** switch it off again ("DNS only"), and they are where they were.
- **Without any record yet,** make one: type `AAAA`, address `100::`, proxied. That one leads
  nowhere, and the Worker answers in its place. Change the old record to this, too, before
  you switch the old host off.
- **A second address, such as `www.your-domain.com`:** after the first deploy, add a route
  for it (`www.your-domain.com/*`) at the Worker → Settings → Domains & Routes, and a proxied
  record. Each deploy keeps the routes at the site's own domain. One can look at the site
  there, but signing in needs the address in `EXTRA_ALLOWED_ORIGINS`, too.
- **The site moves to another address:** take the Worker's old routes away, and change
  `CLIENT_URL`. If the old address is at another domain, the token needs the right for that
  one, too, until the first deploy is through.
- **The API's record stays "DNS only"** when the API is on Cloud Run. Otherwise Google can't
  renew its certificate, which one only notices months later.

Now sign in there, with each provider. That's what nobody could try before.

#### 4. Go back to the version before

In the dashboard at the Worker → Deployments, or from your computer. It takes seconds:

```bash
cd apps/web-cloudflare
bunx wrangler login
bunx wrangler versions list                    # the tag is the commit
bunx wrangler versions deploy <version-id>@100% -y
```

The next deploy goes live by itself again, unlike on Cloud Run.

#### What is different there

- **`NEXT_PUBLIC_*` go into the build,** as everywhere. In `wrangler.jsonc` they do nothing.
- **Capital letters count in an address.** `/CHATS` is "Not Found" there.
  <!-- ── quickdraw-experimental:start ── -->
- **Cloudflare can add a script to your pages by itself,** such as the one of its Web
  Analytics. The app that everybody gets refuses each script that isn't its own, so that one
  counts nobody there. Switch it off in the dashboard. Or let it in, with
  `https://static.cloudflareinsights.com` behind `script-src` in
  `apps/web-experimental/scripts/policy.ts`.
  <!-- ── quickdraw-experimental:end ── -->

Only for what Next.js draws:

- **No page may renew itself.** With the first `revalidate`, `revalidateTag` or `"use cache"`,
  the app needs [a bucket and a queue](https://opennext.js.org/cloudflare/caching), and the
  token one more right (Account, Workers R2 Storage, Edit).
  `apps/web-cloudflare/open-next.config.ts` is the place.
- **`next/image` sends pictures as they are.** To have them smaller, add
  `"images": { "binding": "IMAGES" }` to `wrangler.jsonc`. Cloudflare counts those.
- **A file from `apps/web/public` goes out without asking the Worker.** If `next.config.mjs`
  has a rule for one, `run_worker_first` in `wrangler.jsonc` has to name it, and the build
  says so.

To see it on your computer, in the server that Cloudflare uses:

```bash
bun run build:cloudflare
bun run --cwd apps/web-cloudflare start   # http://localhost:3000
bun run test:cloudflare                   # the browser tests about what a server says
```

<!-- ── quickdraw-experimental:start ── -->

#### Without the standard app

The app that everybody gets can also run there by itself: one page of code beside finished files
(`apps/web-cloudflare/alone`). Nothing is drawn when somebody asks, so the free plan's 10 ms are
enough for each page. The Deploy workflow still brings both apps. To see this one on your computer:

```bash
NEXT_PUBLIC_API_URL=http://localhost:4000 bun run build:alone
bun run --cwd apps/web-cloudflare start:alone   # http://localhost:3000
bun run test:alone-cloudflare                   # the browser tests about what a server says
```

<!-- ── quickdraw-experimental:end ── -->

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

## Option 3: A server of your own that fetches the branch

A server with bun, Node.js (`.nvmrc`) and [pm2](https://pm2.keymetrics.io) needs
nothing else from here. `pm2.config.cjs` runs both apps in production,
`quickdraw-chat-api` and `quickdraw-chat-web`. Leave `DEPLOY_API` and `DEPLOY_WEB`
unset, and the Deploy workflow deploys nothing beside it.

In a clone of `main`, put the settings into `.env.prod` (git ignores it), each value
in single quotes, because a shell reads them, too:

```bash
DATABASE_URL='postgresql://user:password@localhost:5432/dbname'
JWT_SECRET='...'                                     # and ENCRYPTION_KEY, as above
CLIENT_URL='https://your-domain.com'
API_URL='https://api.your-domain.com'
NEXT_PUBLIC_API_URL='https://api.your-domain.com'    # the web app's build
NEXT_PUBLIC_SITE_URL='https://your-domain.com'
BACKEND_PORT=4000
FRONTEND_PORT=3000
```

Then, for the first version and for each one after it:

```bash
git pull --ff-only
bun install --frozen-lockfile
(
  set -a
  . ./.env.prod
  bun run build && bun run db:migrate:deploy
) && pm2 startOrReload pm2.config.cjs --only quickdraw-chat-api,quickdraw-chat-web
```

- **`NODE_ENV` is `production`** for both, whatever `.env.prod` says. So there is no demo
  sign-in, and the API refuses to start with its flags.
- **The parentheses keep the secrets out of pm2,** which would hand its whole
  environment to the web server.
- **The build writes where the running web app reads.** Between the build and the
  restart, a visitor can get a page of the new version, or miss a file of the old one.
  So do it when few people are there.
- **Go back** with `git checkout <commit before>` and the same lines, but without
  `db:migrate:deploy`: no migration is undone.

Put a reverse proxy or a tunnel with TLS in front, as for Option 2.

### Hosted dev instance (not production, behind a proxy)

A shared development deploy runs with `NODE_ENV=development`, so the
demo-user sign-in can stay on (quickdraw serves it under `development` or
`test` only), on public addresses behind whatever ends its TLS (a tunnel, a
reverse proxy). `pm2.config.cjs` runs both apps there, too, as
`quickdraw-chat-dev-api` and `quickdraw-chat-dev-web`, from `.env.dev` in a clone of
`dev`.

<!-- ── quickdraw-template:start ── -->

The template's own is
`https://quickdraw-dev.techtree.gg` with its API at
`https://quickdraw-io-dev.techtree.gg`, behind a Cloudflare tunnel. Its server
looks for a new commit on `dev` every minute and releases it, so no workflow
deploys it.

<!-- ── quickdraw-template:end ── -->

Such a deploy needs:

```bash
NODE_ENV=development                               # the API process only (pm2.config.cjs defaults it); keep it out of the env in which the web app is built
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
  ten minutes. All of them together only get a part of it, so they never use up the server:
  [how many have room](#how-many-boards-have-room).
- **One API instance** (`--max-instances=1`), because one server puts the strokes of a board in order.
  During a deploy there are two for a while, and [boards know that](#a-deploy-while-people-draw).
- **A board has 500,000 letters at most, and a page 2,000 boxes.** A page shows 10,000 boxes at most, with all
  that its parts repeat, and a board 100,000. Its row never has more than 5 million letters, and its
  threads come on top. An open board takes about 50 MB of memory at most, or half of what all have
  together, if that's less. Whoever wants more than that reads why it doesn't go, and can still take
  something away. Nothing deletes an old board by itself.
- **Names are on one line,** also those from Google, Discord and GitHub. That says nothing about who
  somebody is: people choose their own.

`.claude/rules/security.md` has who may do what, and all the limits.

### How many boards have room

All open boards together have a third of the memory in which Node keeps its data, and that's about half of what
the API has:

| The API has | Open boards have | Boards like this app's own pages, with 400 strokes each | Small boards, with 400 boxes at most |
| ----------- | ---------------- | ------------------------------------------------------- | ------------------------------------ |
| 512 MB      | 90 MB            | 55                                                      | 320                                  |
| 1 GB        | 180 MB           | 105                                                     | 640                                  |
| 2 GB        | 360 MB           | 210                                                     | 1,300                                |
| 4 GB        | 730 MB           | 420                                                     | 2,600                                |

The first two rows are measured (December 2026, with Node 24 as in the image), and the others follow from them.
Only open boards count, however many are stored. A board stays open while somebody is at it, and for ten minutes
after that. When others need the room sooner, those close first that nobody is at.

- **For more boards, give the API more memory:** `--memory` in `.github/workflows/deploy.yml`, where it says
  `512Mi`. From 4 GB up to 15, Node takes no more by itself. There it needs
  `NODE_OPTIONS=--max-old-space-size=<MB>`, with about half of what the API has.
- **When all of it is in use, whoever opens one more board waits.** The page says so, and opens it by itself once
  there's room. Whoever is at a board already draws on, until the open boards have grown to a quarter more than
  that. Then all wait whose board isn't small. What they draw meanwhile stays on their page, and goes out by
  itself. Whoever comes back to a board, as after a deploy, gets in for as long as that.
- **One person alone never gets all of it.** Whoever has more than a quarter waits as soon as only a quarter is
  left: for one more board, and also with what they draw or put somewhere else. Nobody else notices anything.
- **Nor do two of them together.** They wait once both have seven eighths of it, so somebody who has no board open yet
  gets in at once. With three accounts or more, all of it can still be in use.
  <!-- ── quickdraw-game:start ── -->
- **All guests together count as one person,** and they open no board in the last quarter. So guests alone
  never keep out whoever has signed in.
  <!-- ── quickdraw-game:end ── -->
- **What only takes something away goes through for longer,** so whoever has to wait can make room like that. But a
  page sends one thing after the other. As long as something waits on it, that only works in another tab.
- **The log says when it's time for more memory:** "The open boards have all the memory that they get", every
  ten minutes at most, with how many are open.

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
- **A page can be older than its server, too,** because the web app deploys after the API. What was drawn there
  still arrives. Then the page says the same, also when it was loaded again, until the new web app is there.
- **Up to five seconds of drawing can get lost, but only when both draw on the same board in that time.**
  That's what the older server has taken and not stored yet. Its log says which strokes these were ("A newer
  server has this board"). A page that has shown one of them then also drops all that still waits there, and
  says that the board went back to an earlier state.
- **Whoever comes to the new one gets in there,** also when it has [no room for one more board](#how-many-boards-have-room).
  A quarter more is there for them. Only when that is gone as well, or when they have more than a quarter themselves,
  their page waits with what it hasn't sent. And somebody with more than an eighth gets in, but what they have drawn
  waits there while they and one other person have more than seven eighths together. If others then draw more than 400
  strokes on the same board at the older server, the page drops what waits, and says "Too much has changed here while
  this page was away".

**Once, everybody has to go before the new one comes:** when boards are on your server already, and it still
has quickdraw-ui 2026.12.2 or older. Those versions don't look whether a board is newer than they are. They
take out every box that has an arrow or curly quotes in its name, with all that is in it, and store the board
without it. The first version of this app that is safe has 0.3.0 (2026.12.3) or a later one. So:

1. **Copy the table `boards`,** or the whole database.
2. **Stop every older server.** On Cloud Run, that's
   `gcloud run services update <APP>-api --region=us-central1 --scaling=0`. Nobody new gets in then, but
   whoever is connected can go on for up to an hour. So wait until no instance runs any more.
3. **Deploy the new version,** and start the service again: the same command with `--scaling=auto`. If the
   deploy doesn't go through while the service is stopped, start it right before.
4. **Don't go back to an older version** once somebody has drawn on a board with the new one. If you have to,
   take the copy of the boards with you.

Whoever still has a board open from before loads it again. Until then, their page doesn't show a box with such
a name. The board itself has it all the same.

With Docker Compose or pm2 (options 2 and 3), one server ends before the next one starts. So there's nothing to
stop, and only the first and the last step are left.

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
   the sign-in is refused (the log says "Refused a sign-in: another account
   signs in to the user with its address, which nobody had verified for
   them"), another user claimed the address unverified: give that user
   another address, or delete it, then sign in again:

   ```sql
   UPDATE users SET email = id || '@unclaimed.local' WHERE id = '<user_id>';
   ```

---

## Health Checks

- API: `GET /health` → `{ "status": "ok", ... }` (the image's HEALTHCHECK
  and CI's `images` job; Cloud Run's startup probe only opens a TCP
  connection to port 8080)
- Web: its server answers `/`

Logs are JSON with GCP severity fields in production (`LOG_LEVEL` to tune),
so Cloud Logging picks them up natively.

The API logs each method's p50, p95 and reply size once a minute, and sends
traces to an OpenTelemetry backend when `OTEL_EXPORTER_OTLP_ENDPOINT` is set.
[docs/observability.md](docs/observability.md) says how to find what is slow
with them. It records no OpenTelemetry metrics: for those, pass
`onCall: otelOnCall({ meter })` to `qd.createServer`, without a `tracer`,
which would draw every call twice.
