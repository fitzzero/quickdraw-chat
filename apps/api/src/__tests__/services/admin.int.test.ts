// The admin screens' edit allowlists. Each service's admin.contract names the
// only fields adminCreate and adminUpdate write (`editable`), and the kit
// applies the contract's list to its handlers: a service-wide Admin edits a
// listed field, any other answers VALIDATION before anything is written, and
// adminMeta reports exactly the listed fields as editable (what the admin
// screens' forms leave read-only).

import { QuickdrawError } from "@fitzzero/quickdraw-core";
import { testPrisma } from "@project/db/testing";
import { chatContract, documentContract, messageContract } from "@project/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestChat, createTestMessage } from "../factories/chat-factory.js";
import { createTestUser } from "../factories/user-factory.js";
import { startTestApp, user, type ApiTestApp } from "../utils/app.js";

let app: ApiTestApp;

beforeAll(async () => {
  app = await startTestApp();
});

afterAll(async () => {
  await app.close();
});

/** An in-process caller with a service-wide Admin grant on every service the admin screens edit. */
async function asAdmin(): Promise<ReturnType<ApiTestApp["as"]>> {
  const person = await createTestUser({ name: "Admin" });
  return app.as({
    ...user(person.id),
    serviceAccess: {
      chatService: "Admin",
      documentService: "Admin",
      messageService: "Admin",
      pushService: "Admin",
      userService: "Admin",
      // ── quickdraw-game:start ──
      gameService: "Admin",
      definitionService: "Admin",
      // ── quickdraw-game:end ──
    },
  });
}

/** The code a call failed with. */
async function codeOf(call: Promise<unknown>): Promise<string> {
  try {
    await call;
    return "allow";
  } catch (error) {
    return error instanceof QuickdrawError ? error.code : String(error);
  }
}

/** The fields adminMeta reports editable, sorted. */
function editableOf(meta: {
  readonly fields: readonly { readonly name: string; readonly editable: boolean }[];
}): string[] {
  return meta.fields
    .filter((field) => field.editable)
    .map((field) => field.name)
    .sort();
}

describe("the admin screens' edit allowlists", () => {
  it("chats: a rename, never the latest activity messageService keeps; no create", async () => {
    const admin = await asAdmin();
    const owner = await createTestUser();
    const chat = await createTestChat({ members: [{ userId: owner.id }] });

    expect(editableOf(await admin.chatService.adminMeta({}))).toEqual(["title"]);
    await admin.chatService.adminUpdate({ id: chat.id, data: { title: "Renamed" } });
    expect(
      await codeOf(
        admin.chatService.adminUpdate({
          id: chat.id,
          // @ts-expect-error -- outside the contract's list: refused by the types, and by the input check from a caller without them
          data: { lastMessageAt: new Date(0).toISOString() },
        }),
      ),
    ).toBe("VALIDATION");
    const row = await testPrisma.chat.findUniqueOrThrow({ where: { id: chat.id } });
    expect(row.title).toBe("Renamed");
    expect(row.lastMessageAt.getTime()).not.toBe(0);
    // a chat needs a member, which no admin edit writes
    expect(Object.keys(chatContract.methods)).not.toContain("adminCreate");
  });

  it("documents: the title and the text, never the owner; no create", async () => {
    const admin = await asAdmin();
    const [owner, other] = await Promise.all([createTestUser(), createTestUser()]);
    const document = await testPrisma.document.create({
      data: { title: "Notes", ownerId: owner.id },
      select: { id: true },
    });

    expect(editableOf(await admin.documentService.adminMeta({}))).toEqual(["text", "title"]);
    await admin.documentService.adminUpdate({ id: document.id, data: { text: "Edited" } });
    expect(
      await codeOf(
        admin.documentService.adminUpdate({
          id: document.id,
          // @ts-expect-error -- outside the contract's list: refused by the types, and by the input check from a caller without them
          data: { ownerId: other.id },
        }),
      ),
    ).toBe("VALIDATION");
    expect(
      await testPrisma.document.findUniqueOrThrow({ where: { id: document.id } }),
    ).toMatchObject({ text: "Edited", ownerId: owner.id });
    // a document needs its owner, which no admin edit writes
    expect(Object.keys(documentContract.methods)).not.toContain("adminCreate");
  });

  it("messages: the text, never the chat or the author; no create", async () => {
    const admin = await asAdmin();
    const [author, other] = await Promise.all([createTestUser(), createTestUser()]);
    const chat = await createTestChat({ members: [{ userId: author.id }] });
    const elsewhere = await createTestChat({ members: [{ userId: other.id }] });
    const message = await createTestMessage({ chatId: chat.id, authorId: author.id });

    expect(editableOf(await admin.messageService.adminMeta({}))).toEqual(["text"]);
    await admin.messageService.adminUpdate({ id: message.id, data: { text: "Corrected" } });
    expect(
      await codeOf(
        admin.messageService.adminUpdate({
          id: message.id,
          // @ts-expect-error -- outside the contract's list: refused by the types, and by the input check from a caller without them
          data: { chatId: elsewhere.id },
        }),
      ),
    ).toBe("VALIDATION");
    expect(
      await codeOf(
        admin.messageService.adminUpdate({
          id: message.id,
          // @ts-expect-error -- outside the contract's list: refused by the types, and by the input check from a caller without them
          data: { authorId: other.id },
        }),
      ),
    ).toBe("VALIDATION");
    expect(await testPrisma.message.findUniqueOrThrow({ where: { id: message.id } })).toMatchObject(
      {
        text: "Corrected",
        chatId: chat.id,
        authorId: author.id,
      },
    );
    // a message needs its chat and its author, which no admin edit writes
    expect(Object.keys(messageContract.methods)).not.toContain("adminCreate");
  });

  it("users: every field the admin screens edit, the grants included", async () => {
    const admin = await asAdmin();

    expect(editableOf(await admin.userService.adminMeta({}))).toEqual([
      "email",
      "image",
      // ── quickdraw-game:start ──
      "isGuest",
      // ── quickdraw-game:end ──
      "name",
      "serviceAccess",
    ]);
  });

  it("users: an emptied name is none, since adminMeta says that it takes null", async () => {
    const admin = await asAdmin();
    const person = await createTestUser();
    const { fields } = await admin.userService.adminMeta({});

    // what the forms send null for
    expect(editableOf({ fields: fields.filter(({ nullable }) => nullable === true) })).toEqual([
      "image",
      "name",
      "serviceAccess",
    ]);
    await admin.userService.adminUpdate({ id: person.id, data: { name: null } });
    expect(
      await testPrisma.user.findUniqueOrThrow({ where: { id: person.id }, select: { name: true } }),
    ).toEqual({ name: null });
  });

  it("users: an address an admin types is unverified until a provider verifies it", async () => {
    const admin = await asAdmin();
    const person = await createTestUser({ emailVerified: true });
    const verification = async (): Promise<unknown> =>
      testPrisma.user.findUniqueOrThrow({
        where: { id: person.id },
        select: { email: true, emailVerified: true },
      });

    await admin.userService.adminUpdate({ id: person.id, data: { name: "Renamed" } });
    expect(await verification()).toEqual({ email: person.email, emailVerified: true });
    await admin.userService.adminUpdate({ id: person.id, data: { email: "typed@test.com" } });
    expect(await verification()).toEqual({ email: "typed@test.com", emailVerified: false });
  });

  it("push subscriptions: nothing, as the screens only read and delete them", async () => {
    const admin = await asAdmin();

    expect(editableOf(await admin.pushService.adminMeta({}))).toEqual([]);
  });

  // ── quickdraw-game:start ──
  it("game worlds: the name, never the slug clients find it by or the chat the server links", async () => {
    const admin = await asAdmin();
    const world = await testPrisma.gameWorld.create({
      data: { slug: "admin-test", name: "World" },
      select: { id: true },
    });
    const chat = await createTestChat({ members: [{ userId: (await createTestUser()).id }] });

    expect(editableOf(await admin.gameService.adminMeta({}))).toEqual(["name"]);
    await admin.gameService.adminUpdate({ id: world.id, data: { name: "Renamed" } });
    expect(
      await codeOf(
        admin.gameService.adminUpdate({
          id: world.id,
          // @ts-expect-error -- outside the contract's list: refused by the types, and by the input check from a caller without them
          data: { slug: "elsewhere" },
        }),
      ),
    ).toBe("VALIDATION");
    expect(
      await codeOf(
        admin.gameService.adminUpdate({
          id: world.id,
          // @ts-expect-error -- outside the contract's list: refused by the types, and by the input check from a caller without them
          data: { chatId: chat.id },
        }),
      ),
    ).toBe("VALIDATION");
    expect(await testPrisma.gameWorld.findUniqueOrThrow({ where: { id: world.id } })).toMatchObject(
      { name: "Renamed", slug: "admin-test", chatId: null },
    );
  });

  it("definitions: every field of the content", async () => {
    const admin = await asAdmin();

    expect(editableOf(await admin.definitionService.adminMeta({}))).toEqual([
      "data",
      "enabled",
      "key",
      "type",
      "version",
    ]);
  });
  // ── quickdraw-game:end ──
});
