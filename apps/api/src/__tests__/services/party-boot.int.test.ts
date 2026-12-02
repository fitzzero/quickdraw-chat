/**
 * A boot with a party a previous run left open, as the API's root boots:
 * `ensureGlobalWorld` before `createServer`, so `qd` has no dispatcher yet
 * (no test app in this file, unlike `party.int.test.ts`).
 */
import { describe, it, expect, beforeEach } from "vitest";
import { PARTY_WORLD_KIND } from "@project/shared";
import { testDb, testPrisma, resetDatabase, seedTestUsers } from "@project/db/testing";
import { ensureGlobalWorld } from "../../services/game/bootstrap.js";
import { createTestChat } from "../factories/chat-factory.js";

beforeEach(async () => {
  await resetDatabase();
});

describe("a boot before the server exists", () => {
  it("ends a party left open and empties its chat", async () => {
    const users = await seedTestUsers();
    const chat = await createTestChat({ members: [{ userId: users.regular.id }] });
    const world = await testPrisma.gameWorld.create({
      data: {
        slug: "party-left-open",
        name: "Party LEFT",
        kind: PARTY_WORLD_KIND,
        code: "LEFT",
        hostUserId: users.regular.id,
        chatId: chat.id,
      },
    });

    await ensureGlobalWorld(testDb);
    const row = await testPrisma.gameWorld.findUniqueOrThrow({ where: { id: world.id } });
    expect(row.closedAt).not.toBeNull();
    expect(await testPrisma.chatMember.count({ where: { chatId: chat.id } })).toBe(0);
  });
});
