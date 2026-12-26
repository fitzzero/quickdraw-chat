---
paths:
  - "apps/api/src/auth/**/*"
  - "scripts/load-env.sh"
  - ".env.infra"
  - ".env.infra.codespaces"
  - "env.example"
  - "pm2.config.cjs"
  - "apps/api/src/index.ts"
---

# Dev Auth & Environment

## Environment layering

`scripts/load-env.sh <command>` loads, lowest precedence first:

1. `.env.infra`: checked-in development defaults (database URL, ports,
   URLs, development flags)
2. an optional secrets layer (a commented hook for a secret manager)
3. `.env.local`: secrets and overrides, gitignored (see `env.example`)

Real environment variables (CI) always win. `bun run dev` and the database
scripts already run through the loader.

## Development sign-in (no OAuth credentials needed)

- **Mock OAuth** (`ENABLE_MOCK_OAUTH=true`, on in `.env.infra`): "Continue
  as demo user" on the login page runs a real OAuth code flow against
  `/auth/mock/provider/*`, served by the API itself (the auth routes kit's
  `mock({ listUsers })` provider). The page shows it when the API lists it
  in `GET /auth/providers` (no web-side flag). The picker lists users from
  the database: run `bun run db:seed` first (admin@demo.local,
  moderator@demo.local, user@demo.local).
- **Development credentials** (`ENABLE_DEV_CREDENTIALS=true`): a socket may
  sign in by naming a user in its handshake (`auth: { userId }`, no token),
  through `socketAuth({ devCredentials })` and `auth/dev-credentials.ts`;
  an unknown user id is refused. The integration tests use it.
  <!-- ── quickdraw-game:start ── -->
  So do the netcode bench's bots.
  <!-- ── quickdraw-game:end ── -->

Both run **only under `NODE_ENV` `development` or `test`** (`.env.infra`
sets `NODE_ENV=development`; vitest sets `test`): the API refuses to boot
with either flag set under any other `NODE_ENV`, unset included
(`index.ts`), `devCredentials` answers nothing there, quickdraw's
`socketAuth` throws at startup when given development credentials there and
refuses such a handshake, and the kit serves none of the mock provider's
routes there. Keep every layer when touching auth.

## A hosted development instance

A deploy outside production on public addresses (the template's dev deploy,
behind a tunnel; `DEPLOYMENT.md`, "Hosted dev instance") keeps the mock on
and needs, besides `CLIENT_URL`:

- `NODE_ENV=development` (the template's `pm2.config.cjs` defaults to it):
  under any other `NODE_ENV` the API refuses to boot with the mock's flag.
- `API_URL`, its public URL. With `CLIENT_URL` or an `EXTRA_ALLOWED_ORIGINS`
  entry off localhost and no `API_URL`, the API refuses to boot in every
  `NODE_ENV` (`apiUrlProblem` in `config.ts`; `apiUrl()` throws the same)
  rather than send sign-ins to `http://localhost:<port>`. Local development
  keeps that fallback.
- `TRUST_PROXY` (`trustProxyFromEnv`), the proxies in front, as a hop
  count (the linked `quickdraw-services.md`); unset, 1 in production and
  for an `https:` `API_URL` (logged as inferred), else off.

Its login page offers what `GET /auth/providers` lists: the demo-user
picker, plus Google, Discord or GitHub only where their credentials are set.

## Bootstrap access

- `ADMIN_EMAILS`: comma-separated emails that get Admin on every service at
  their next sign-in or handshake (`grants.ts`), once a sign-in provider
  verified the address for that user (`User.emailVerified`; the mock
  provider verifies every address it signs in).
- `SERVICE_DEFAULT_ACCESS`: grants every signed-in user starts with, under
  their own (format `serviceName:Level,...`; `.env.infra` gives
  `userService:Read`). Under any `NODE_ENV` but development and test, a level
  above `Read` refuses to boot (`defaultAccessProblem` in `config.ts`).
