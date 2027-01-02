---
paths:
  - "apps/web-cloudflare/**/*"
  - "apps/web/next.config.mjs"
  - "apps/browser-tests/cloudflare*"
  - "scripts/deploy-places.sh"
  - ".github/workflows/deploy.yml"
---

# The web app on Cloudflare

`apps/web-cloudflare` makes a Cloudflare Worker out of the web app's finished build, with
[OpenNext](https://opennext.js.org/cloudflare). `DEPLOYMENT.md` ("The web app on Cloudflare") has
what an owner does: the account, the token, the DNS record, and the way back.

- **What an address answers is said once, in `apps/web/next.config.mjs`:** redirects, rewrites, headers, and
  who gets which app. OpenNext's Worker reads it out of the build. So `worker.ts` has no table of its own, and
  only does what Next.js can't know: plain http becomes https.
- **It's a folder of its own,** and no part of `apps/web`: OpenNext and wrangler bring some 300 MB along, which
  every web image would install, too. And in a folder that has both settings, wrangler hands its `deploy` on to
  OpenNext's. That one fills a cache at Cloudflare first, and ours lies among the files.
- **`run_worker_first` in `wrangler.jsonc` names the files that the Worker sees first,** because
  `next.config.mjs` says something about them. All others go out without it, with the headers that
  `scripts/build.ts` writes into `_headers`. The build stops when one is missing in the list.
- **Never a pattern with "!" in there.** Cloudflare then asks the files alone, and `_headers` also counts for
  their 404. During a deploy, a new page can ask an old version for a script. The browser would keep for a year
  that it isn't there.
- **Next's server is a module of its own** (part 2 of `scripts/build.ts`), and only loads when a page needs it.
  A new Worker starts in half the time without it. The patterns in `rules` have to match its name as
  OpenNext's Worker imports it.
- **Pages that Next.js has prepared lie among the files** (`open-next.config.ts`), and nobody can write there. So
  no page may renew itself (`revalidate`, `revalidateTag`, `"use cache"`) until somebody adds a bucket and a queue.
  <!-- ── quickdraw-experimental:start ── -->
- **Our "Not Found" comes from its file, too** (`ourNotFound` in `open-next.config.ts`). In `next start`, a route
  sends it, and here that would load Next's server for everybody who mistypes an address.
  <!-- ── quickdraw-experimental:end ── -->
- **The deploy sets a route, and never a custom domain.** wrangler asks nobody in CI, and a custom domain takes the
  address away from whatever has it. A route only counts once the DNS record goes through Cloudflare. Until
  then, each version has an address of its own at `workers.dev` (`preview_urls`).
- **To a token that lacks a right, Cloudflare only says "Authentication error".** So `scripts/rights.ts` looks before
  anything is built, and `scripts/deploy.ts` reads out of wrangler's words what is missing. A deploy that asks for
  something new, such as a bucket, needs its right in both, and in `DEPLOYMENT.md`.
- **A version's message is the site's host, and nothing else.** By it, the next deploy knows whether the Worker of
  that name is this app, whatever other routes it has. A version without one is judged by its routes.
- **Nobody can try a deploy without an account.** But `workerd`, which runs in `wrangler dev`, is the server that
  Cloudflare has, too. `bun run test:cloudflare` runs the browser tests about what a server says against it.
  <!-- ── quickdraw-experimental:start ── -->
  And `scripts/served.ts` in `apps/web-experimental` asks it for each page and file.
  <!-- ── quickdraw-experimental:end ── -->
  It listens at `localhost`. At `127.0.0.1`, `worker.ts` already sends one on to https.
  <!-- ── quickdraw-experimental:start ── -->

## The quickdraw-ui app alone

`apps/web-cloudflare/alone` is a Worker of its own, for the quickdraw-ui app without the standard one and without Next.js.
It sends the folder that `bun run build:alone` makes, and no workflow deploys it yet.

- **The two lists in that folder say nearly all,** `_redirects` and `_headers`. Cloudflare reads them by itself, so
  `worker.ts` has no addresses and no headers of its own.
- **With settings only, three answers would be wrong,** and they are why there's a Worker:
  - A script that isn't there would be a page, and a browser would keep that for a year. Now it's a 404 that nobody keeps.
  - Over plain http, one would get the page, and nobody can sign in there. Now it leads on to https.
  - `/board/abc/` would be "Not Found". Now it leads to `/board/abc`.
- **Each page has its line in `run_worker_first`,** or Cloudflare sends it over http without asking the Worker.
  `worker.test.ts` compares them with `src/ours.ts`. wrangler refuses a line that another one covers, such as `/chats/new`
  beside `/chats/*`. So a page counts as a request of the plan, and a file costs nothing.
- **Ask `ASSETS` for `/404`,** and never for `/404.html`: that only leads on to the first one.
- **`bun run test:alone-cloudflare` tries it in `wrangler dev`.** `scripts/served.ts --alone` asks for each page and file
  first. To look at it: `bun run --cwd apps/web-cloudflare start:alone`.
  <!-- ── quickdraw-experimental:end ── -->
