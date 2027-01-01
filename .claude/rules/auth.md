---
paths:
  - "apps/api/src/app.ts"
  # ── quickdraw-game:start ──
  - "apps/api/src/auth/**/*"
  # ── quickdraw-game:end ──
  - "apps/web/src/lib/auth.ts"
  - "apps/web/src/app/auth/**/*"
  - "apps/web/src/components/auth/**/*"
---

# Auth

How identity works in production: quickdraw's managed sign-in, which `signIn` in
`apps/api/src/app.ts` sets up. Development sign-in (the mock provider, development
credentials, env layering) is in [dev-auth.md](dev-auth.md); the hardening inventory in
[security.md](security.md).

## The pieces

`defineApp` (`@fitzzero/quickdraw-core/server/app`) keeps sessions, accounts and users in the
tables `Session`, `Account` and `User`. This app says only which ways there are to sign in
(`with`), who somebody is afterwards (`loadPrincipal`), and where a sign-in ends that names no
page (`successPath: "/"`: without it, quickdraw sends people to `/auth/callback`, which neither
web app has). `app.build({ database })` gives a test the same sign-in over its own database.

- **Routes:** each provider's
  `/auth/{provider}/start` and `/callback`, `/auth/providers`, `/auth/me`,
  `/auth/logout` and `/auth/logout-all` (POST, rate limited by the kit). A
  sign-in returns to the page that its `returnTo` names (its address, query
  and hash, on one of the allowed origins; the kit refuses any other with
  422), to `/` when it names none, or to `/auth/login?error=...`. There is no
  page of the web app's own in between.
  <!-- ── quickdraw-game:start ── -->
  Plus `POST /auth/guest` (`auth/guest.ts`): a real user marked `isGuest`, so
  signed-out visitors can play; it answers `{ userId, name, token }` (the
  token for clients without cookies; the web uses the cookie).
  <!-- ── quickdraw-game:end ── -->
- **Providers** (`with`): `"google"`, `"discord"` and `"github"` take their keys from the
  environment (`GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, and so on). One without its keys
  isn't offered, and one of the pair alone refuses to boot. So does a server outside
  development and tests on which nobody could sign in. `"demo"` is the mock, for development.
  GitHub's email is the address its `/user/emails` lists as verified; with none verified, the
  user gets the placeholder address (below).
- **What is served**: `GET /auth/providers` answers
  `{ providers: [{ id, name, kind }] }`, the sign-ins the routes serve now,
  in the order of `with`, public and never cached. The login page reads it.
- **Users:** a sign-in finds the user by provider account, or creates one (the user, then its
  account, in one transaction), through the tracked `db`, so a screen showing the user hears
  what a sign-in changes on their row. Provider tokens are stored encrypted with
  `ENCRYPTION_KEY`, which only development and tests may lack; an avatar has to be https.
  Linking by email fails closed as the linked `quickdraw-services.md` says ("Sign-in
  and boot fail closed": a verified address only, `User.emailVerified`,
  else the `<providerAccountId>@<provider>.local` placeholder). An address counts whichever
  way it's written, in capitals or not (`users_lower_email_idx` serves that look), and is
  stored in small letters. A verified address never links a user someone signed in to before
  without a provider verifying it: that sign-in is refused. A known account's later sign-in
  records an address its provider now verifies (the stored one, or in place of its
  placeholder). A new user whose name is taken gets it with a tag ("Alex#4821",
  `withFreeName`), and the users service's `onWrite` stores an address an admin types as
  unverified.
- **Sessions:** untracked writes, since they are not live data. An hourly sweep deletes
  expired rows.
- **Grants:** the user's `User.serviceAccess` over `SERVICE_DEFAULT_ACCESS`, or Admin on
  every service for an `ADMIN_EMAILS` user whose address a provider verified
  (stored on their row the first time). An `ADMIN_EMAILS` address no
  provider verified gets the defaults only, without the grants on its row.
  A tracked write to that column (the admin screens' grants editor) reaches the
  user's open sockets.
- **Settings:** quickdraw reads them, and `start()` names every wrong one and doesn't start
  (`— refusing to start`). `apiUrl`, `jwtSecretFromEnv`, `isDevelopmentEnv` and
  `allowedOriginsFromEnv` are there for the app's own code. A setting of the app's own is
  checked by a function in `problems`.
- **A Conveyor pod's previews** (development and test only): the allowed
  origins include this pod's own (`utils/preview-origins.ts`). The demo sign-in stays at
  the address that the browser came by, a preview's too, because the kit sends
  the mock's redirects to the API itself as paths.

## The one credential

A session is a JWT naming a `Session` row (`sid`): the JWT proves the claim,
the row makes it revocable. The same credential authenticates every socket,
HTTP call and REST route, carried in an httpOnly cookie (`__Host-session`
over HTTPS, `session` over plain HTTP or when `COOKIE_DOMAIN` shares it with
subdomains) or as a token (`auth.token` in a handshake, a bearer header).
No token ever appears in a URL. Signing out revokes the row and ends that session's
sockets. What a service keeps open with somebody besides, it ends in its own
`onDisconnectUser`.

<!-- ── quickdraw-game:start ── -->

The Discord Activity (`auth/discord-activity.ts`) is the one sign-in outside the
kit's providers: its page POSTs the Embedded App SDK's code, and the route
starts a session with `issueSession` and answers its token, which the page
sends as `auth.token`. It sets no cookie: the page never
uses one (the iframe drops third-party cookies). The answer is `no-store`, and
each request to Discord ends after 10 seconds (the sign-in then answers 401).

<!-- ── quickdraw-game:end ── -->

<!-- ── quickdraw-experimental:start ── -->

## Keys for boards

An agent draws on boards with a key (`services/board/keys.ts`), and that's no
sign-in. `POST /agents/boardService/{method}` is a second `createHttpRouter` on the
server's dispatcher, whose `authenticate` knows keys and nothing else. Never wrap
`socketAuth` for something like this: core knows its function, and only that one
gets the session cookie on `/qd`.

A key is `board_` and a JWT over a row in `sessions` with the provider `board-key`,
signed with a secret made from `JWT_SECRET`. What it may do is in `security.md`. There
are two ways to get one:

- **On the developer's machine the MCP server makes it** (`boardKeyFor`). It takes the
  last one again, because every session of an agent starts such a server.
- **At a test site a person makes it** (`boardService.makeKey`), and puts it into
  `.env.local` on the machine of their agent, with the address that belongs to it
  (`BOARD_KEY` and `BOARD_URL`). From then on the tools of the MCP server there call
  that site. Its name and its last use are in `board_keys`, a table of its own, because
  nobody could sign in with a `sessions` that lacks a column.

<!-- ── quickdraw-experimental:end ── -->

## REST routes

An app route that needs a signed-in user takes
`requireSession(keys, { loadPrincipal: userPrincipal })` with the `keys` that `routes` in
`app.ts` gets (see `api-conventions.md`), never a hand-rolled JWT check: it reads the
cookie and the bearer token by the same rule as the sockets, and answers the
cookie from a page outside the auth routes' allowed origins 403 (the routes
writing to the same `keys.sessions` object give the list). The route reads
the session with `sessionOf<AppPrincipal>(req)` (a person's principal,
`kind: "user"`) and calls services as `qd.caller(principal)`, which loads
the user's grants as a socket's handshake does.
The renewal route of quickdraw's push kit takes `tokenPrecedence: "bearer-first"`, and so
can a route of yours: a request that names a Bearer token is decided by that token alone (a bad one
answers 401, never the cookie's user), and one without it by the cookie
under its Origin rule. A route anyone may call takes `optionalSession`
instead, which refuses nothing (`optionalSessionOf(req)` is `null` for an
anonymous caller, called as `qd.caller(null)`).

## The web side

The client's helpers speak the kit's routes: `signInUrl(provider, {
...AUTH_ROUTES, returnTo })` is `/auth/{provider}/start?returnTo=<page>`, and
`signOut(AUTH_ROUTES)` and `signOutEverywhere(AUTH_ROUTES)` POST
`/auth/logout` and `/auth/logout-all` with the cookie (`AUTH_ROUTES`, in
`apps/web/src/lib/auth.ts`, is where the API is). A sign-out rejects when the
API refuses or cannot be reached (the session may still be live: say so);
follow a successful one with a full page navigation so the socket reconnects
signed out.

A page that sends somebody to `/auth/login` keeps its path in the tab
(`sessionStorage`, `RETURN_TO_KEY`), and the login page makes the `returnTo` of
it (`signInReturnTo`, `lib/auth.ts`: a path of this site, or home). It stays
there while one is at `/auth/login`, so whoever calls a sign-in off at the
provider and tries again still gets back; every other page forgets it
(`forgetReturnTo`, in `Providers`).

<!-- ── quickdraw-experimental:start ── -->

The quickdraw-ui app does the same in its `src/app.ts`, with the same key.

<!-- ── quickdraw-experimental:end ── -->

The login page offers the sign-ins the API serves (the linked
`quickdraw-client.md`): it reads `authProviders(AUTH_ROUTES)` (the kit's
`GET /auth/providers`, under a plain TanStack `useQuery`) and renders `SignInOptions`
(`apps/web/src/components/auth/`): a button per OAuth provider labelled with
its `name`, the demo-user picker for the mock, a retry when the request
fails, and a notice when nothing is served.

## Adding a provider

1. Add it to `signIn.with` in `apps/api/src/app.ts`: an object implementing `OAuthSignInProvider` (`authorizeUrl`, `profile`, and
   a `name` for its button: without one the button shows its id).
2. Register `{API_URL}/auth/{id}/callback` with the provider; add its client
   id and secret to `env.example` and the deploy secrets.
3. The login page offers it once the API serves it (`GET /auth/providers`),
   as "Continue with <name>"; for a button in its colors, add its id to
   `ProviderButton` in `apps/web/src/components/auth/SignInOptions.tsx`.
