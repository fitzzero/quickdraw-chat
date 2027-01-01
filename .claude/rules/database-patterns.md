---
paths:
  - "packages/db/**/*"
  - "**/*.prisma"
  - "apps/api/src/db.ts"
---

# Database Patterns

```typescript
import { db, prisma } from "@project/db"; // tracked (services), untracked (seeds, sessions)
import type { Chat, Message, Prisma, PrismaClient } from "@project/db";
```

- Schema at `packages/db/prisma/schema.prisma`; the generated client is
  `packages/db/prisma/generated` (gitignored, `bun run db:generate`).
  PascalCase models, `@@map("snake_case")` table names.
- **A new model or field has the name that schema.org has for it** (`https://schema.org/<name>`), if that means the same: `Event`, `Order`, `Comment`; `name`, `text`, `telephone`, `startDate`.
- **Another row is that name and `Id`:** `author` and `authorId`. What belongs to somebody's account has `userId`.
- **What the database notes about a row keeps Prisma's names:** `createdAt`. `dateCreated` is when the thing itself was made.
- **If nothing fits, plain words:** `level`, `status`. But none that people would misread, such as `address` for a link.
- **A field that pages read keeps its name,** `title` for example, or has both names for one release.
- `db` is `trackPrisma(...)` over the same pool, typed
  `Tracked<PrismaClient>`: every service writes through it, and so do
  sign-ins (in `qd.run`), so quickdraw's flush sends entity frames and
  collection deltas (the linked `quickdraw-services.md` has the rules: no
  nested writes, `writes` for other models, `ctx.touch` for raw SQL). A
  helper that writes takes `Tracked<PrismaClient>`, or
  `TrackedTransaction<PrismaClient>` when it may run inside
  `db.$transaction` (both from `@fitzzero/quickdraw-core/prisma`), so the
  untracked client handed to one is a type error. `prisma` is untracked:
  seeds, the auth routes' `Session` rows and the bootstrap admin's grants
  (every load answers a bootstrap admin those grants, so a reload of their
  sockets would change nothing).
  <!-- ── quickdraw-game:start ── -->
  The guest sign-in creates its users through it too: no subscriber can
  hold a user made that moment.
  <!-- ── quickdraw-game:end ── -->
  Both are created on first use, so importing the package needs no
  `DATABASE_URL`. One-shot scripts end with `close()`.
- Access lives in the data three ways, each read by a row policy:
  `User.serviceAccess` (service-wide grants, JSON), `Document.acl` (a
  `[{ userId, level }]` JSON list) and the `ChatMember` membership table.
- A column a collection orders by must be a real column: `Chat.lastMessageAt`
  is maintained by `postMessage`, and by deleting the chat's latest message
  (it defaults to the chat's creation time).
- A count a list shows is a column too, never a read of the relation per
  list: `Chat.memberCount` is kept by every membership write in its
  transaction, through the tracked client
  (`apps/api/src/services/chat/membership.ts`), so the lists get it.
- A delete removes through the tracked client, first and in its
  transaction, every row the database would cascade with it, so the lists
  holding them are told: a chat's delete its messages and memberships
  (`deleteChatRows`), a user's delete (the admin screens) their rows in
  every service (`deleteUserRows`, `apps/api/src/services/user/delete.ts`:
  their chats, messages, documents and push subscriptions).
  <!-- ── quickdraw-game:start ── -->
  The user's game scores go too, and the parties they host end; a game
  world's chat stays as it is, and nobody becomes its Admin.
  <!-- ── quickdraw-game:end ── -->
  <!-- ── quickdraw-experimental:start ── -->
  Their boards go too, what they have said at others, and what they have chosen
  on the page with every input.
  <!-- ── quickdraw-experimental:end ── -->
  The `users_count_out_of_chats` trigger stays as the database's own net
  for a user row deleted some other way: it counts out the memberships the
  cascade removes, and after the service's delete finds none. A seed or
  factory that makes chats with members sets the count.
- Each number of rows in a `createMany` and each length of an `in` list is a
  query plan of its own, kept in memory (about 0.7 KB a row). Bound every
  list a caller sends, in its contract. Write a batch that can pass 100 rows
  and varies in size in fixed steps: as many thousands as fit, then
  hundreds, then tens, then single rows.
- **Schema changes need a migration**: after editing `schema.prisma`, run
  `bun run db:migrate` (creates and applies the migration), then
  `bun run db:generate` (Prisma 7, the linked `quickdraw-services.md`).
  There is no `db:push` script, and never run `prisma db push`: the
  `migrate-check` CI job (`prisma migrate diff --exit-code`) fails a schema
  without its migration.
  Commit `packages/db/prisma/migrations/` with the schema.
- Every pool comes from quickdraw's `openDatabase` (`packages/db/src/index.ts`; a
  test's own from `openTestDatabase`), never from `new Pool(...)`: see "When the database goes silent" below.
- Migrations also feed the test databases: the PGlite template is cached by
  a fingerprint of the migrations and rebuilds when they change.
- Seeding: `packages/db/src/seed.ts` (`bun run db:seed`) creates the demo
  users the mock sign-in picker shows, a welcome chat and a document; keep
  it idempotent. The rows are `seedDemo` in `demo.ts`, which every browser test
  starts from too.
- Test helpers: `packages/db/src/testing.ts` (`@project/db/testing`):
  `testPrisma` (untracked, for seeding), `testDb` (tracked), `testDatabase` (both,
  as `app.build` and `testServer` take them), `closeTestDatabase()` (ends the
  connections they opened, once a test file is done), `resetDatabase()` and `seedTestUsers()`.
- Models: `User`, `Account`, `Session`, `Chat`, `ChatMember`, `Message`,
  `Document`, `PushSubscription`.
  <!-- ── quickdraw-game:start ── -->
  The game adds `GameWorld`, `GameScore` and `Definition`.
  <!-- ── quickdraw-game:end ── -->
  <!-- ── quickdraw-experimental:start ── -->
  The quickdraw-ui app adds `Board`, `BoardThread`, `BoardWord`, `BoardPin`,
  `BoardKey` and `Inputs`.
  <!-- ── quickdraw-experimental:end ── -->

## When the database goes silent

A line can go dead without anybody saying so. quickdraw's `openDatabase` ends a query after
`DB_QUERY_TIMEOUT_MS` (20 s: a delete with `timeout: 20_000` can need all of it for one
query). `silent-database.int.test.ts` has each case, and most of them need
`TEST_DATABASE_URL`.

**`query_timeout` in the pool alone loses data without a word.** When the query and the
ROLLBACK after it both get no answer, Prisma's adapter gives the connection back without an
error, and its transaction is still open. The next write lands in there, its caller hears
that it's stored, and nobody ever commits it. So quickdraw does these together:

- **`release`:** a connection that comes back with something open
  (`getTransactionStatus()` isn't `"I"`) is ended.
- **`idle_in_transaction_session_timeout`:** the database doesn't hear that a line is dead,
  and would keep the rows locked that the transaction has written.
- **`tcp_keepalives_*` and `tcp_user_timeout`, for the database's side:** it keeps a dead
  connection for two hours otherwise, and has no room for new ones after a few silences. It
  lets go after a minute of one that rests. One that works on something, or waits for a
  lock, notices later.
- **`statement_timeout`, a moment after our own limit:** the database stops a query that we
  have given up. Otherwise each new try would add one more. It has to come second: its own
  word is an error like any other, after which a page asks the same slow read once more. Not
  alone, since in a silence its word doesn't arrive.
- **The other connections that have rested since then go too.** Each would cost another
  request its time. Their sockets are destroyed, since a goodbye never gets an answer.
- **The error is `TIMEOUT`**, also when the line of a write breaks before the
  limit: nobody knows. A page then looks, and doesn't say "failed". Two keep their errors: a
  query that was never sent, since a page would wait for it in vain, and a read whose line
  breaks, since a page asks that once more.
- **The log has the reason,** once a minute (`[PG] The database gave no answer: …`).

**A write that says `TIMEOUT` may be stored.** What somebody sees then:

| Write                                           | Done again                                                              |
| ----------------------------------------------- | ----------------------------------------------------------------------- |
| A message with an id (both web apps)            | `CONFLICT`, which means that it's there, once                           |
| A message without an id (an agent)              | There twice                                                             |
| A new chat, document or key                     | There twice. The empty one can be deleted                               |
| Members, levels, shares                         | Nothing changes, or it says that they are in, or gone, already          |
| A change of a title, a profile, a push endpoint | The same again                                                          |
| A guest's sign-in                               | A second guest                                                          |
| A delete, or leaving a chat                     | `FORBIDDEN`. Only a service-wide Admin hears `NOT_FOUND` after a delete |

**quickdraw looks for such a write by itself,** and once it's stored, every open page gets it
like any other. When the database is still silent, it looks again every few seconds, for two
minutes after the first answer. So let the error go on to the caller: never look for the row,
and never touch it. Outside of a transaction it can't find a create without an id.

**Whoever is taken out of a chat while that answer gets lost is out all the same.** They hear
nothing that is written later, and their connection is closed: at once when quickdraw finds the
removal stored, and after a second without an answer. Their page connects anew by itself, and gets
what they may still read.

What our own code does after the commit doesn't run then. Nobody gets a push for such a message,
and whoever has the list of members open sees a removal when they open it anew (`memberUpdate`).

Give a new method that creates something an id that the page makes, as `postMessage` has it,
when having it twice would be more than an annoyance.

<!-- ── quickdraw-experimental:start ── -->

At a board, strokes and words have ids of their own, and the page sends them again by itself:
each is there once. The row is only written over the stroke that this server knows
(`OpenBoard.write`). A new board can be there twice, as a chat can.

<!-- ── quickdraw-experimental:end ── -->
