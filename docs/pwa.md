# PWA & Web Push

The web app is an installable PWA with optional Web Push
notifications. Everything works with push disabled; setting the VAPID keys
turns the notification features on.

## What's included

| Piece                                                                 | Where                                                                          |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Web app manifest (`id`/`start_url`/`scope`, maskable icons)           | `apps/web/public/site.webmanifest`                                             |
| Service worker: installability, push, notification click, resubscribe | `apps/web/public/sw.js`                                                        |
| SW registration (API origin passed via query string)                  | `apps/web/src/hooks/useServiceWorker.ts` → called in `src/providers/index.tsx` |
| The browser's half of push, without React                             | `apps/web/src/lib/push.ts`                                                     |
| Apple/standalone metadata                                             | `apps/web/src/app/layout.tsx` (`appleWebApp`, `manifest`)                      |
| `sw.js` no-cache header (new versions roll out without hard refresh)  | `apps/web/next.config.mjs`                                                     |
| Push opt-in toggle + test-notification button                         | `apps/web/src/app/account/page.tsx` via `usePushNotifications`                 |
| `pushService`: `subscribePush` / `unsubscribePush` / `sendTestPush`   | `apps/api/src/services/push-subscription/index.ts`                             |
| REST `POST /api/push/resubscribe` (SW renewal — SWs have no socket)   | `apps/api/src/services/push-subscription/rest.ts`                              |
| New-message pushes to offline chat members                            | `messageService.postMessage` → `notifyNewMessage` (push-subscription)          |
| `PushSubscription` rows (endpoint-unique, pruned on 410/404)          | `packages/db/prisma/schema.prisma`                                             |

<!-- ── quickdraw-experimental:start ── -->

The quickdraw-ui app names the same manifest on its pages (`apps/web-experimental/pages.html`),
and its account page switches push with the same `lib/push.ts`. A notification opens a plain
address, and an app on a home screen begins at `/`. Both apps are there, so one gets the one
that is chosen in this browser.

The service worker keeps no files. If yours does, let it take all of `/_ui/chunks/`: what draws
the quickdraw-ui app's pages comes behind them, so their HTML doesn't name it.

<!-- ── quickdraw-experimental:end ── -->

## Enabling push

1. Generate a VAPID keypair: `bunx web-push generate-vapid-keys`
2. Set in `.env.local` (see `env.example`): `VAPID_PUBLIC_KEY`,
   `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (a `mailto:` you own), and
   `NEXT_PUBLIC_VAPID_PUBLIC_KEY` (same value as the public key).
3. Restart `bun run dev`, sign in, and flip **Notifications** on the
   `/account` page — then use **Send test**.

Without the keys the API boots normally, `pushService` logs one line and
every send is a no-op; the account-page toggle stays disabled, and says that
notifications aren't set up, because the client sees no
`NEXT_PUBLIC_VAPID_PUBLIC_KEY`.

In production the private key belongs in your secret store (GCP Secret
Manager for the Cloud Run deploy); the public key and subject are non-secret
(`apps/api/env.cloudrun.yaml`). The web build needs
`NEXT_PUBLIC_VAPID_PUBLIC_KEY` at build time: a repository variable of that name
for the deploy workflow (**Settings → Secrets and variables → Actions →
Variables**).

## Design notes

- **Sends never block writes.** `postMessage` calls `notifyNewMessage`
  after its write without awaiting it: the push runs in
  `qd.run(fn, { detached: true })`, a unit of work of its own, and its
  failures are logged there.
- **Online members are skipped.** The default online check is quickdraw's
  presence (`qd.presence.isOnline`), so pushes only go to members with no
  live connection. The sender is always skipped.
- **Stale endpoints self-clean.** A 410/404 from the push service deletes
  the subscription row (a tracked write, in the push's own unit of work).
- **A send takes 10 seconds at most,** from the connection to the answer. A
  push service that hasn't answered by then counts as failed, and the user's
  other devices get theirs regardless.
- **Pushes go only to the browsers' push services:** `PUSH_SERVICE_HOSTS` in
  `packages/shared/src/contracts/helpers.ts`, over https. `subscribePush`
  refuses another address with `VALIDATION` and logs its host. A stored row
  whose host isn't in the list is removed at the next send. If a browser's
  users get no notifications, look for that log line and add the host.
- **The transport is injectable** (`configurePush({ transport,
isUserOnline })`, which the server calls at start-up), which is how the
  integration tests capture deliveries without real push services — and how
  you'd swap in a different delivery channel.
- **The REST route** authenticates with the auth routes kit's
  `requireSession`, then calls `pushService.subscribePush` in process, so
  the renewal is validated, checked and written exactly as from a socket.
- **Payload shape** is `PushNotificationPayload` in `@project/shared`
  (`{ title, body, url, tag }`); the service worker consumes exactly that.
  Push payload budgets are ~4kb — keep it small.
- **No offline caching**: the SW `fetch` handler is a deliberate
  pass-through (required for installability). Forks wanting offline support
  add their caching strategy there.
- Notifications `tag` is `chat-<id>`, so a newer message replaces the
  previous notification per chat instead of stacking.

## Fork notes

- The name that people see on a home screen and in a search is in
  `site.webmanifest` and `lib/site.ts`.
- Generate a **fresh** VAPID keypair per deployment — never reuse another
  deploy's keys.
  <!-- ── quickdraw-game:start ── -->
- `scripts/strip-game.mjs` leaves all PWA and push files as they are.
  <!-- ── quickdraw-game:end ── -->
