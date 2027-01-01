# PWA & Web Push

The web app is an installable PWA with optional Web Push
notifications. Everything works with push disabled; setting the VAPID keys
turns the notification features on.

## What's included

| Piece                                                        | Where                                                               |
| ------------------------------------------------------------ | ------------------------------------------------------------------- |
| Web app manifest (`id`/`start_url`/`scope`, maskable icons)  | `apps/web/public/site.webmanifest`                                  |
| Apple/standalone metadata                                    | `apps/web/src/app/layout.tsx` (`appleWebApp`, `manifest`)           |
| Service worker: two lines that load quickdraw's from the API | `apps/web/public/sw.js`                                             |
| Its registration on every page (`registerServiceWorker`)     | `apps/web/src/providers/index.tsx`                                  |
| Its headers: no cache, and which code it may run             | `apps/web/next.config.mjs`                                          |
| Push opt-in toggle + test-notification button (`usePush`)    | `apps/web/src/app/account/page.tsx`                                 |
| `pushService`: who has which browsers, and the test          | `apps/api/src/services/push-subscription/index.ts` (`push.service`) |
| Its contract                                                 | `packages/shared/src/contracts/push.ts` (`push.contract`)           |
| New-message pushes to chat members who are away              | `apps/api/src/services/message/notify.ts` (`push.send`)             |
| `PushSubscription` rows (one per browser)                    | `packages/db/prisma/schema.prisma`                                  |

All else is the **push kit** of quickdraw, and a fix to it comes with the next version: sending, the
service worker's own code, and the API's two addresses for it (`GET /api/push/sw.js` and
`POST /api/push/resubscribe`), which `defineApp` brings. Its chapter "Push kit" is in
`apps/api/node_modules/@fitzzero/quickdraw-core/README.md`.

<!-- ── quickdraw-experimental:start ── -->

The quickdraw-ui app names the same manifest on its pages (`apps/web-experimental/pages.html`),
and its account page switches push with the same kit, without React (`pushOf`). A notification opens a plain
address, and an app on a home screen begins at `/`. Both apps are there, so one gets the one
that is chosen in this browser.

The service worker keeps no files. If yours does (below), let it take all of `/_ui/chunks/`: what draws
the quickdraw-ui app's pages comes behind them, so their HTML doesn't name it.

<!-- ── quickdraw-experimental:end ── -->

## Enabling push

1. Generate a VAPID keypair: `bunx web-push generate-vapid-keys`
2. Set in `.env.local` (see `env.example`): `VAPID_PUBLIC_KEY`,
   `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (a `mailto:` you own), and
   `NEXT_PUBLIC_VAPID_PUBLIC_KEY` (same value as the public key).
3. Restart `bun run dev`, sign in, and flip **Notifications** on the
   `/account` page — then use **Send test**.

**Set all three of the API's settings or none.** With only some of them, or with keys
that are no pair, the API refuses to start and says what is missing. Without
any it starts, logs one line and sends nothing; the account-page toggle stays disabled, and says that
notifications aren't set up, because the client sees no
`NEXT_PUBLIC_VAPID_PUBLIC_KEY`.

In production the private key belongs in your secret store (GCP Secret
Manager for the Cloud Run deploy, and a line in `deploy-api`'s `secrets`:
`DEPLOYMENT.md`); the public key and subject are non-secret
(`apps/api/env.cloudrun.yaml`). The web build needs
`NEXT_PUBLIC_VAPID_PUBLIC_KEY` at build time: a repository variable of that name
for the deploy workflow (**Settings → Secrets and variables → Actions →
Variables**).

## A notification of your own

Call `push.send` with the handler's `ctx`, once what it tells of is stored, and never in a
transaction:

```ts
import { push } from "@fitzzero/quickdraw-core/server";

push.send(ctx, {
  to: assigneeId, // or a list of users' ids
  title: "You have a new task",
  body: task.title,
  url: `/tasks/${task.id}`, // where a click leads
  tag: `task-${task.id}`, // the next one with the same tag takes its place
});
```

It returns at once, and what goes wrong is a line in the log. Whoever has the app open gets
none, unless the message says `evenWhenOpen: true`. When it takes look-ups to know who hears
of it, do them in `qd.run(fn, { detached: true })`, as `message/notify.ts` does, and only if
there are keys.

- **Another push service:** the API sends only to those of the browsers, and refuses any other
  address. If a browser's users get no notifications, look for the line in the log that names
  its host, and add that: `push.service(pushContract, { hosts: ["push.example.com"] })`.
- **Another picture:** `icon` and `badge`, in the same place.
- **A service worker that does more,** such as pages without a network: write it below the two
  lines in `apps/web/public/sw.js`.

## Design notes

- **A new message costs its sender nothing.** `postMessage` calls `notifyNewMessage` after its
  write and doesn't wait. The look-ups and the sends run in a unit of work of their own.
- **Whoever has the app open gets none,** on any device (`qd.presence.isOnline`), and the author
  never does.
- **Browsers that are gone are forgotten:** when a push service answers 404 or 410, the row is
  deleted. Somebody has up to 50 browsers, and one more takes the place of the oldest.
- **A browser that was switched on a moment ago** gets its first notification after two seconds.
  Push services need that long to know it.
- **The service worker's code comes from the API,** so a new quickdraw brings a new one without a
  change here. A policy in `next.config.mjs` lets it run code from this site and the API alone,
  since any script can write another address into `/sw.js?apiUrl=`. It's only there in
  production: the API of a pod's preview has an address that the config doesn't know.
- **A sign-out leaves notifications on** in that browser, until somebody else opens the account
  page there. The README's chapter says how to switch them off with it.
- **No offline caching.** The worker only has what makes the app installable.
- A chat's notifications have the `tag` `chat-<id>`, so a newer message replaces the last one.

## Fork notes

- The name that people see on a home screen and in a search is in
  `site.webmanifest` and `lib/site.ts`.
- Generate a **fresh** VAPID keypair per deployment — never reuse another
  deploy's keys.
  <!-- ── quickdraw-game:start ── -->
- `scripts/strip-game.mjs` leaves all PWA and push files as they are.
  <!-- ── quickdraw-game:end ── -->
