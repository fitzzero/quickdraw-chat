---
paths:
  - "apps/api/src/services/**/*"
  - "apps/api/src/app.ts"
  - "apps/api/src/quickdraw.ts"
  - "apps/api/src/mcp-server.ts"
  - "packages/shared/src/index.ts"
  - "packages/shared/src/contracts/**/*"
  - "packages/shared/src/types/**/*"
---

# Service Architecture

How quickdraw 5.0 services work (contracts, `qd.defineService`, tracked
writes, collections, kits, access policies) is in the linked rules
`quickdraw-services.md` and `quickdraw-access.md`; to add a service end to
end, use the `quickdraw-new-service` skill. This file is what is particular
to this app.

## Where things live

- **Contracts**: `packages/shared/src/contracts/<service>.ts`, one per
  service, collected in `contracts/index.ts` (the `contracts` map the web
  client is built from, keyed by service name: `qd.chatService`). Schema
  helpers shared by the contracts are in `contracts/helpers.ts`. A browser
  gets the same contracts without their schemas (`client-patterns.md`), and a
  new one needs nothing for that. Only the values of an enum come from a
  constant, as `ACCESS_LEVELS` does, and not from its schema: `options`, `enum`
  and `values` throw there.
- **Named shapes**: `packages/shared/src/types/<service>.ts` names what the
  apps use (`ChatDTO = EntityOf<typeof chatContract>`, `ChatListItem`) and
  holds the wire types no contract owns.
- **Services**: `apps/api/src/services/<name>/index.ts`, each a
  `qd.defineService(contract, {...})` object. `qd` comes from
  `apps/api/src/quickdraw.ts` (the one `initQuickdraw`); never make another.
- **The list**: `apps/api/src/services/index.ts` exports `services`; the API
  server, the MCP server and the tests all take theirs from it, so a new
  service is registered once, there. The access snapshot takes it too, and
  needs a row of the new service in its `seed` and `rows`
  (`testing-patterns.md`).
  <!-- ── quickdraw-game:start ── -->
  The netcode bench takes it too.
  <!-- ── quickdraw-game:end ── -->
- **Clients**: `db` from `@project/db` is the tracked client every service
  writes through (handlers receive it as `db`), typed `Tracked<PrismaClient>`;
  `prisma` is the untracked one, for seeds, sessions and the bootstrap
  admin's grants only (`no-untracked-write` lints it).
  <!-- ── quickdraw-game:start ── -->
  The guest sign-in creates its users through it too.
  <!-- ── quickdraw-game:end ── -->

## The services as examples

| Service           | Row policy                                   | Shows                                                                                                                                                                                                                                                                                                                                                                                          |
| ----------------- | -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `userService`     | `anyOf(owner("id"), everyone("Read"))`       | public profiles with tiered `fields` (`email`, `serviceAccess` at Admin); grants edited by the admin kit (`grants: true`)                                                                                                                                                                                                                                                                      |
| `chatService`     | `members({ model: "chatMember", ... })`      | a membership table changed under the sharing kit's rules but one stricter (`membership.ts`: only an Admin changes a member at the caller's own level, where the kit lets peers change peers); `myChats` as a `via` collection whose item is columns only (`Chat.memberCount` is kept by each membership write); the `memberUpdate` event to the chat's roster room (`getChatMembers` joins it) |
| `messageService`  | `anyOf(inherit({ from: chat }), owner(...))` | `byChat` anchored on the chat; `writes: ["chat"]` keeps `Chat.lastMessageAt` (the `myChats` order); a detached push                                                                                                                                                                                                                                                                            |
| `documentService` | `jsonAcl("acl", { owner: "ownerId" })`       | the read/write, sharing and admin kits only, no hand-written method                                                                                                                                                                                                                                                                                                                            |
| `pushService`     | `owner("userId")`                            | quickdraw's push kit: the service has no method of its own                                                                                                                                                                                                                                                                                                                                     |

<!-- ── quickdraw-game:start ── -->

The game's two services: `gameService` (on `GameWorld`, `everyone("Read")`)
shows the realtime kit, with a channel, a stream, events and app rooms
(`game-patterns.md`); `definitionService` (no row policy: public reads,
admin kit writes) holds content edited in the admin screens and applied to
the running sim (`onChanged`).

<!-- ── quickdraw-game:end ── -->

<!-- ── quickdraw-experimental:start ── -->

`boardService` has the rights of a document, and a drawing that lives in the
server's memory while somebody is at the board: `web-experimental.md`, "Boards".
`inputsService` is the smallest one: a row for each person with their own id
(`owner("id")`), a method that makes it the first time, and the read/write kit's
`update`. The sentences that its page shows stand in its schema:
`web-experimental.md`, "What somebody changes".

<!-- ── quickdraw-experimental:end ── -->

## Conventions here

- A method a kit implements but this app writes by hand says why, right
  above it: `// quickdraw: hand-written because it answers { error: ... }`.
  Most do so because the web shows a typed result (`{ error: "name_taken" }`,
  `{ error: "user_not_found" }`, `{ error: "already_member" }`) where the kit would throw a code.
- Expected failures throw `QuickdrawError` with a code; a typed `{ error }`
  result is only for a failure a form shows as a normal outcome.
- Every contract member has a `describe` (the contract, each method,
  collection, channel, stream and event): what it is for, in a sentence or
  two. Agents read a method's as its MCP tool's description, and the API
  reference leads each section with it. Lint's `require-describe` is an
  error here. `database-patterns.md` says how a field gets its name. It has a
  sentence of its own (`.describe("…")`, as the last word) where its name and
  its limits don't say enough.
- Principals carry a kind (`AppPrincipal` in `quickdraw.ts`): `"user"` for
  every sign-in (`userPrincipal`), `"agent"` for the MCP server's caller.
  `initQuickdraw({ kinds: ["user", "agent"] })` admits both; a service or a
  method that only a person may use narrows it with `kinds: ["user"]`, which
  refuses an agent acting for the user whatever its grants (`pushService`;
  as methods' own, `chatService.deleteChat` and its admin-screen twin
  `adminDelete`, and `userService`'s `adminCreate`, `adminUpdate` and
  `adminSetGrants`, which write grants, and `adminDelete`: narrow every method that does the same
  thing). Never check the kind in a handler. A test principal carries one
  too (`user(id)` and `agent(id)` in `__tests__/utils/app.ts`): without it
  every call is `FORBIDDEN`.
  <!-- ── quickdraw-experimental:start ── -->
  A third kind is `"board-agent"`, an agent with a key for boards. It's no
  default kind, so a service that names no kinds refuses it, and only
  `boardService` names it.
  <!-- ── quickdraw-experimental:end ── -->
- What a service needs configured at start-up is module state set by each
  root, not constructor arguments: `configureUsers` (the server a deleted
  user's sockets end on).
  <!-- ── quickdraw-game:start ── -->
  The game's too: `createGameRuntime` (the sim), `onChanged` (definition
  edits).
  <!-- ── quickdraw-game:end ── -->
  <!-- ── quickdraw-experimental:start ── -->
  And `createBoards` (the open boards), which a root closes before its server.
  <!-- ── quickdraw-experimental:end ── -->
- A delete removes first the rows the database would cascade with its row
  (`onDelete: Cascade`), through the tracked client, in its own transaction
  (the admin kit's `prepare`, with `transaction: { timeoutMs }` for a large
  one), so the lists and sockets holding them hear it: a chat's delete its
  messages and memberships (`deleteChatRows`), a user's delete their rows in
  every service (`deleteUserRows`), each model listed in the service's
  `writes`.
- Background work a handler does not await runs in
  `qd.run(fn, { detached: true })` (see `notifyNewMessage`).
- A notification is `push.send(ctx, { to, title, ... })` from
  `@fitzzero/quickdraw-core/server`, behind the transaction that wrote what it
  tells of (`services/message/notify.ts`, `docs/pwa.md`).
- A spot where the framework fell short is marked
  `// quickdraw-5.0 finding: ...` with the smallest workaround; remove both
  once a quickdraw release fixes it.
- Comments in contracts and services say what the code does now, never how
  an older version did it.
- After changing a contract or a service's access, run `bun run docs:generate`
  and commit `docs/api` (CI runs `bun run docs:check`): the pages come from
  the contracts and, with `--services`, the services' access.
