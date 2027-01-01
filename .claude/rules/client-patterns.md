---
paths:
  - "apps/web/**/*"
---

# Client Patterns

The typed client (`useEntity`, `useCollection`, `useQuery`, `useMutation`,
events, channels, optimistic updates, `qd.invalidate`) is in the linked
`quickdraw-client.md`; component tests in `quickdraw-testing.md`. This is
how the web app uses it.

## The client and the provider

- `apps/web/src/lib/quickdraw.ts` exports the one client,
  `qd = createQuickdrawClient(contracts)`, keyed by service name:
  `qd.chatService.myChats.useCollection(userId)`,
  `qd.messageService.postMessage.useMutation()`. Components import `qd` from
  `../lib/quickdraw`, and the hooks that take no client (`useQuickdraw`,
  `useJoin`, `useAdminServices`, `adminOf`) and the auth helpers from
  `@fitzzero/quickdraw-core/client`.
  <!-- ── quickdraw-storybook:start ── -->
  Storybook's mock of that one module stands in for `qd`, and the mock's own
  provider (`qd.$Provider`) for the connection `useQuickdraw()` reads.
  <!-- ── quickdraw-storybook:end ── -->
- `apps/web/src/providers/index.tsx` mounts `QuickdrawProvider` with
  `client={qd}`, the API's URL and no `auth`: the session is the httpOnly
  cookie the handshake carries, and the server's hello names the user.
  <!-- ── quickdraw-game:start ── -->
  The Discord Activity route (`/discord`) mounts its own provider with a
  token, since the Discord iframe drops third-party cookies.
  <!-- ── quickdraw-game:end ── -->
- **A page has no schemas.** `@project/shared` has a build of its own for
  browsers (`packages/shared/tsup.config.ts`): of every contract, core's
  `forPages` leaves what the client reads, such as names and a `limit`. Its
  `fields` are empty there, and a `describe` or an event's `payload` is
  `undefined`, whatever the types say. `.parse`, `.safeParse` and whatever else
  asks a schema throw. What comes from outside is checked with a plain guard
  there (`isAccessLevel`). Vitest runs in Node, where the schemas are, so a
  `.parse` that throws in the app passes in a component's test.
  `browser-build.test.ts` in that package compares the two builds.
  <!-- ── quickdraw-game:start ── -->
  One page is an exception: whoever hosts a party is the server of that game,
  and loads `@project/shared/checked` for it (`useParty`).
  <!-- ── quickdraw-game:end ── -->
- Server data never gets a wrapper hook in `src/hooks/` and is never copied
  into React state: read it from `qd.<service>.<member>` where it is shown.
  `src/hooks/` holds UI hooks only (`useFilteredNavigation`,
  `usePushNotifications`, `useErrorText`, ...).

## Patterns in this app

- **Live lists** are collections: the sidebar and `/chats` read
  `qd.chatService.myChats.useCollection(userId)` (one item per chat, the
  index holding the whole list), the chat window
  `qd.messageService.byChat.useCollection(chatId)` with `loadMore` for
  older messages. `KeepPlace` (`components/chat/`) goes around a list that
  grows at its top, and leaves what somebody reads where it is.
- **The page scrolls, never a box around it** (`app/globals.css`): only the
  window's place comes back with "Back", and Next starts a new page at the
  window's top. `scroll-padding-top` there is the top bar's height, so nothing
  comes to stand under it. A list with a box of its own (a chat's messages)
  looks after its place itself.
- **One row, live**: `qd.<service>.useEntity(id)` (a chat's title, a user's
  profile, a document). Fields tiered in the contract (`email`,
  `serviceAccess`) are optional in its `data`: guard them.
- **Somebody's name or picture beside a list's items** comes from their live
  row (`qd.userService.useEntities(ids)`, `ChatWindow`): the copy in an item
  stays as it was when the item loaded, and shows only while the row isn't
  there. One request asks for all the ids, and a row that is on the page twice
  is held once.
- **A send shown at once**: the mutation's `optimistic` adds the row it
  creates with `cache.addItem(collection, scope, item, { onRefused: "keep" })`
  (give it the collection's `order` fields), and the list styles
  `useCollection().pending` as sending (`ChatWindow`: a message shows at
  once, then the server's row in its place). The row carries an id the
  client made (`newId()` from `@fitzzero/quickdraw-core/client`, a UUID:
  `crypto.randomUUID()` is missing on a plain-http page), sent in the input and written by the
  create: when the connection drops after the call went out, or it times
  out, the server may have the row, so it stays, in
  `useCollection().checking` too (shown as checking), until the scope's
  next load finds it by that id or refuses it; a second call with the id
  fails `CONFLICT` instead of writing twice. A refused one leaves the items
  for `useCollection().refused`, which the window shows last, each with its
  `error`, `retry()` (the same call again, through the mutation hook) and
  `dismiss()`: the client keeps them, never component state, so they
  outlive the window. The input waits while `pending` is not empty: a row
  being checked is pending too, though its call has already failed.
- **Query-shaped reads** (a join, an aggregate): `useQuery`; an event that
  carries the new result writes it into the query's cache with
  `qd.<service>.<query>.setData(input, result)`.
- **Rooms joined by a call**: `useJoin(qd.<service>.<method>, input, { enabled })`,
  which runs the call again on every connection (a new socket is in no app
  room), never an effect on `hello` or `isConnected`. The chat sidebar reads
  its roster this way: `getChatMembers` puts the socket in the chat's room,
  where `memberUpdate` carries each new roster; `onJoined` and the event both
  `setData` it, and the roster reads the query's cache (`enabled: false`).
  A refusal stands until the next connection: show the join's `error` with
  a button that calls its `retry()` (the same call, at once, on this
  socket), never toggle `enabled` to run it again.
  <!-- ── quickdraw-game:start ── -->
  The game page joins its world room (`watchWorld`) and its player
  (`joinGame`, while the user plays) this way; a refused `joinGame` keeps
  the pre-game dialog open with the reason, and its button retries.
  <!-- ── quickdraw-game:end ── -->
- **Who is signed in**: `useQuickdraw()` gives `userId`, `serviceAccess`
  (the grants), `isKnown`, `status` and `reconnecting`. `userId === null` is
  "signed out" once `isKnown` (see `AuthGate`): gate on it before showing
  sign-in prompts. While `isKnown` is false, `status` `"disconnected"` or
  `"refused"` is signed out too: the server ended the session (signed out on
  another device, revoked, expired) or refused a connect for it, and
  quickdraw emptied its cache (`sessionEnded()` in `lib/auth.ts` says so);
  any other status is still connecting. A reconnect keeps the user and the
  page (`reconnecting` shows a notice).
- **Admin screens** (`/admin`, `components/admin/`) are generic: the
  services come from `useAdminServices(qd)` (it asks only the services the
  hello's grants allow), and every table and form from the service's
  `adminMeta` through `adminOf(qd, key)` (one shape for every admin kit,
  typed by field name). The kit's rows are not live: after its own writes a
  screen reads its list again and puts the row the write returned in
  `adminGet`'s cache (`setData`), never in React state. The forms show the
  fields whose `showInForm` is not `false`; a user's grants
  (`showInForm: false` on the server) have their own editor
  (`UserServiceAccessEditor`, which sends only the changed grants through
  `adminSetGrants`), shown for the field the kit marks `kind: "grants"`.
- **Sign-in and sign-out** go through the auth routes kit with the client's
  `signInUrl(provider, { ...AUTH_ROUTES, returnTo })`, `signOut(AUTH_ROUTES)`
  and `signOutEverywhere(AUTH_ROUTES)` (`AUTH_ROUTES` in
  `apps/web/src/lib/auth.ts` says where the API is, and `signInReturnTo` there
  makes the page to come back to); a sign-out that rejects left the session
  live. A page without React asks `whoIsHere`, `waysToSignIn` and
  `holdAdminServices` of `@fitzzero/quickdraw-core/client/core` instead of
  these hooks.
  The login page offers the sign-ins the API lists in `GET /auth/providers`
  (`authProviders(AUTH_ROUTES)` under a plain TanStack `useQuery`: no
  quickdraw method serves it), each by the `name` the API gives it, never
  ones a `NEXT_PUBLIC_*` flag names.
- **A phone's layout** is CSS: what differs by screen in how a page looks
  goes in `sx` breakpoints (`display: { xs: "none", md: "block" }`), which
  are right in the first frame; `useIsMobile()` decides behavior only, since
  the server's HTML always holds its answer for a desk.
- **Errors** shown to people: `useErrorText()` maps a `QuickdrawError`'s
  code to a translated message. A list or a row that failed to load shows
  `LoadFailed` (`components/feedback/`) in its place, with the read's
  `refresh` or `refetch` behind its "Try again". So the page isn't loaded
  anew, and what somebody has typed elsewhere on it stays. Ask for the
  `error` before saying that there is nothing: a failed `useCollection` hands
  back an empty list with `isLoading` false. A row on the screen stays there
  whatever a later read says (`app/chats/[chatId]/page.tsx`).

<!-- ── quickdraw-game:start ── -->

## The game client

The game is drawn in the page by a TypeScript client (`apps/web/src/game/`),
not an engine embed, in three layers:

- **The netcode** is the shared package's `GameClientCore`
  (`packages/shared/src/game/client/`): prediction and reconciliation, the
  remote interpolators on the world clock, the food window. The bench bots
  run the same core, so what the bench measures is the client the page runs.
- **The shell** (`shell.ts`, `input.ts`, `bench.ts`) owns one
  `requestAnimationFrame` loop. Each display frame the core steps the local
  predictor on its own 40 Hz accumulator (sending the newest input) and
  renders every remote at the render tick; the shell points the camera (the
  local head, or the spectate camera's target) and hands the frame to the
  renderer. No fixed-rate physics timer: the local snake moves at the
  display's rate.
- **The renderer** is one interface (`render/renderer.ts`) and one
  implementation (`render/pixi/`, PixiJS 8). Only that folder imports the
  engine (`__tests__/boundary.test.ts` pins it), so a fork swaps engines by
  replacing it (`docs/game-renderer.md`: the contract, the swap and the
  checks a new renderer passes); the body-path walk, the palette and the
  spectate camera sit beside the interface for the same reason. The one
  rule: per-frame work is transform updates only; nothing geometry-shaped
  is built in `draw` (one circle texture, particles for the food and the
  body segments, the grid built once per change of the bounds, a label
  laid out only when its name changes). `stats().geometryBuilds` counts
  the builds; the client sends it in its bench telemetry, and the browser
  tier's scorecard gates it (`tier2.geometryBuildsPerMin` must be 0;
  `bun run bench:web`), with the main thread's work per frame beside it
  (`tier2.frameWorkMs`, reported).

A party (host mode) is the same client over the host's link: `useParty`
hosts or joins on the page's socket, and the client's `PartyTransport`
(`wire/partyTransport.ts`) holds the host-served feeds (`partyWorld` and
`partyEvents`) and sends `partyInput` on it. The game client itself never
opens a link.

One socket per user: the page's. `GameSurface` joins the world's room
(`useJoin(watchWorld)`, and `joinGame` while the user plays), and the
client's transport (`wire/pageTransport.ts`) holds the world stream, hears
the world's events and sends input on the same connection. Both transports
use quickdraw's functions for code without React (`holdStream`, `onEvent`,
`channelOf`) on the page's live data, `useQuickdraw().live`: nothing that
arrives at the tick rate goes through a hook, and none of it is a raw
socket frame (lint's `no-raw-socket` holds there too). The local snake is
placed by the first own snapshot after the page's join, never from the bootstrap, which may be
ticks old. `?gpu=webgl|webgpu` picks the backend (Pixi's default is WebGL;
both are measured), `?debug=1` shows the renderer's stats (the backend, fps, the main thread's
work per frame as mean/p99 ms, draw calls, builds, the newest tick),
`?remotes=playback|present` picks where the other snakes render (the
shared client's `RemotesMode`, game-patterns.md; A/B play), and
`?bench=1` is
the bench's mode: a connection of the client's own to the bench server,
telemetry to `window.QuickdrawBench`.

<!-- ── quickdraw-game:end ── -->

## UI text and styling

- No raw strings in `Typography`, `Button` or a `Tooltip`'s `title`
  (lint-enforced): `useTranslations()` from next-intl with keys in
  `apps/web/src/messages/en.json`.
- Every control has a name: its text or its label, or an `aria-label` where
  it shows neither (an icon button, a field with a placeholder, a lone
  switch). Screen readers say it, and browser tests find things by role and
  name (`__tests__/names.test.tsx`). Never a link inside a button.
- The key handler of a text field asks `isComposing(event)` (`lib/keys.ts`)
  before it takes Enter or Escape: an input method (Japanese, Chinese,
  Korean) uses both for the word it is composing.
- MUI `sx` with theme tokens (`"text.primary"`, `"grey.800"`), never raw
  hex; the theme is `apps/web/src/theme/index.ts`.
  <!-- ── quickdraw-storybook:start ── -->
  A new component gets a story beside it (`storybook.md`).
  <!-- ── quickdraw-storybook:end ── -->
