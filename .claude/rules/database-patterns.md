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
  (`grants.ts`: every load answers a bootstrap admin those grants, so a
  reload of their sockets would change nothing).
  <!-- ── quickdraw-game:start ── -->
  The guest sign-in creates its users through it too: no subscriber can
  hold a user made that moment.
  <!-- ── quickdraw-game:end ── -->
  Both are created on first use, so importing the package needs no
  `DATABASE_URL`. One-shot scripts end with `disconnectPrisma()`.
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
  Their boards go too, and what they have said at others.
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
- Migrations also feed the test databases: the PGlite template is cached by
  a fingerprint of the migrations and rebuilds when they change.
- Seeding: `packages/db/src/seed.ts` (`bun run db:seed`) creates the demo
  users the mock sign-in picker shows, a welcome chat and a document; keep
  it idempotent. The rows are `seedDemo` in `demo.ts`, which every browser test
  starts from too.
- Test helpers: `packages/db/src/testing.ts` (`@project/db/testing`):
  `testPrisma` (untracked, for seeding), `testDb` (tracked, for
  `createTestApp`), `resetDatabase()` and `seedTestUsers()`.
- Models: `User`, `Account`, `Session`, `Chat`, `ChatMember`, `Message`,
  `Document`, `PushSubscription`.
  <!-- ── quickdraw-game:start ── -->
  The game adds `GameWorld`, `GameScore` and `Definition`.
  <!-- ── quickdraw-game:end ── -->
  <!-- ── quickdraw-experimental:start ── -->
  The quickdraw-ui app adds `Board`, `BoardThread`, `BoardWord`, `BoardPin` and
  `BoardKey`.
  <!-- ── quickdraw-experimental:end ── -->
