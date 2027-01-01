import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest";
import { QuickdrawError, type CollectionFrame } from "@fitzzero/quickdraw-core";
import { describeAccessMatrix } from "@fitzzero/quickdraw-core/testing";
import { testPrisma, resetDatabase, seedTestUsers } from "@project/db/testing";
import type { ChatListItem } from "@project/shared";
import { userService } from "../../services/user/index.js";
import {
  agent,
  startTestApp,
  subscribeEntity,
  subscribeScope,
  user,
  type ApiTestApp,
} from "../utils/app.js";
import { signIn, signInProfile } from "../utils/auth.js";
import { createTestChat, createTestMessage } from "../factories/chat-factory.js";
import { createTestUser } from "../factories/user-factory.js";

type Users = Awaited<ReturnType<typeof seedTestUsers>>;

let app: ApiTestApp;
let users: Users;

beforeAll(async () => {
  app = await startTestApp();
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await resetDatabase();
  users = await seedTestUsers();
  app.frames.clear();
});

function as(userId: string): ReturnType<ApiTestApp["as"]> {
  return app.as(user(userId));
}

async function codeOf(call: Promise<unknown>): Promise<string> {
  try {
    await call;
    return "allow";
  } catch (error) {
    return error instanceof QuickdrawError ? error.code : String(error);
  }
}

describe("UserService field tiers (email and grants at Admin)", () => {
  it("sends a user their own email", async () => {
    const socket = await app.connect(user(users.regular.id));
    const reply = await subscribeEntity(socket, "userService", users.regular.id);
    expect(reply).toMatchObject({
      ok: true,
      r: [
        { ok: true, d: { id: users.regular.id, name: "Regular User", email: users.regular.email } },
      ],
    });
    socket.close();
  });

  it("sends another user's profile without their email", async () => {
    const socket = await app.connect(user(users.regular.id));
    const reply = await subscribeEntity(socket, "userService", users.admin.id);
    expect(reply).toMatchObject({ ok: true, r: [{ ok: true, d: { name: "Admin User" } }] });
    if (!reply.ok) throw new Error("expected rows");
    const [row] = reply.r;
    if (row === undefined || !("d" in row)) throw new Error("expected the row");
    expect(row.d).not.toHaveProperty("email");
    expect(row.d).not.toHaveProperty("serviceAccess");
    socket.close();
  });

  it("answers getMe with the caller's own row, email and grants included", async () => {
    const me = await as(users.admin.id).userService.getMe({});
    expect(me).toMatchObject({ id: users.admin.id, email: users.admin.email });
    expect(me?.serviceAccess).toMatchObject({ userService: "Admin" });
  });
});

describe("UserService admin kit", () => {
  it("lists every user, with their emails, for a service-wide Admin", async () => {
    const page = await as(users.admin.id).userService.adminList({ page: 1, pageSize: 20 });
    expect(page.items).toHaveLength(3);
    expect(page).toMatchObject({ total: 3, page: 1, pageSize: 20, totalPages: 1 });
    expect(page.items.map((row) => row.email).sort()).toEqual(
      ["admin@test.com", "moderator@test.com", "user@test.com"].sort(),
    );
  });

  it("gets a user by id", async () => {
    const row = await as(users.admin.id).userService.adminGet({ id: users.regular.id });
    expect(row).toMatchObject({
      id: users.regular.id,
      name: "Regular User",
      email: "user@test.com",
    });
  });

  it("creates, updates and deletes a user", async () => {
    const admin = as(users.admin.id);
    const created = await admin.userService.adminCreate({
      data: {
        email: "newuser@test.com",
        name: "New User",
        image: null,
        // ── quickdraw-game:start ──
        isGuest: false,
        // ── quickdraw-game:end ──
      },
    });
    expect(created).toMatchObject({ email: "newuser@test.com", name: "New User" });

    const updated = await admin.userService.adminUpdate({
      id: users.regular.id,
      data: { name: "Updated Name" },
    });
    expect(updated.name).toBe("Updated Name");
    expect(
      (await testPrisma.user.findUniqueOrThrow({ where: { id: users.regular.id } })).name,
    ).toBe("Updated Name");

    expect(await admin.userService.adminDelete({ id: created.id })).toBeNull();
    expect(await testPrisma.user.findUnique({ where: { id: created.id } })).toBeNull();
  });

  it("describes the user fields, grants included (edited by their own editor: no column, no form field)", async () => {
    const meta = await as(users.admin.id).userService.adminMeta({});
    expect(meta.serviceName).toBe("userService");
    expect(meta.displayName).toBe("Users");
    const names = meta.fields.map((field) => field.name);
    expect(names).toEqual(expect.arrayContaining(["id", "email", "name", "serviceAccess"]));
    expect(meta.fields.find((field) => field.name === "serviceAccess")).toMatchObject({
      type: "json",
      kind: "grants",
      editable: true,
      showInTable: false,
      showInForm: false,
    });
  });

  it("refuses everyone without a service-wide Admin grant", async () => {
    const regular = as(users.regular.id);
    expect(await codeOf(regular.userService.adminList({ page: 1, pageSize: 20 }))).toBe(
      "FORBIDDEN",
    );
    expect(
      await codeOf(
        regular.userService.adminCreate({
          data: {
            email: "hacker@test.com",
            name: "Hacker",
            image: null,
            // ── quickdraw-game:start ──
            isGuest: false,
            // ── quickdraw-game:end ──
          },
        }),
      ),
    ).toBe("FORBIDDEN");
    expect(await codeOf(regular.userService.adminDelete({ id: users.moderator.id }))).toBe(
      "FORBIDDEN",
    );
    expect(await testPrisma.user.findUnique({ where: { email: "hacker@test.com" } })).toBeNull();
    expect(await testPrisma.user.findUnique({ where: { id: users.moderator.id } })).not.toBeNull();
  });
});

describe("UserService updateUser and grants", () => {
  it("answers { error: 'name_taken' } for a taken name", async () => {
    const regular = as(users.regular.id);
    expect(
      await regular.userService.updateUser({ id: users.regular.id, data: { name: "Admin User" } }),
    ).toEqual({ error: "name_taken" });
    const ok = await regular.userService.updateUser({
      id: users.regular.id,
      data: { name: "Fresh Name" },
    });
    expect(ok).toMatchObject({ name: "Fresh Name" });
  });

  it("refuses to update another user, whatever userService Read grant the caller has", async () => {
    // SERVICE_DEFAULT_ACCESS gives every user userService: Read (setup.ts)
    expect(
      await codeOf(
        as(users.regular.id).userService.updateUser({
          id: users.moderator.id,
          data: { name: "Hijacked" },
        }),
      ),
    ).toBe("FORBIDDEN");
  });

  it("answers a userService Moderate the changed public profile, never the user's email (UPDATEUSER-ANSWER)", async () => {
    const victim = await createTestUser({ name: "Victim", email: "victim@secret.example" });
    const userModerator = await createTestUser({
      name: "User Mod",
      serviceAccess: { userService: "Moderate" },
    });

    const answer = await as(userModerator.id).userService.updateUser({
      id: victim.id,
      data: { name: "Victim Renamed" },
    });
    expect(answer).toEqual({ id: victim.id, name: "Victim Renamed", image: null });
    expect(JSON.stringify(answer)).not.toContain("victim@secret.example");
    // ...as the same caller's subscription to that user strips it
    const socket = await app.connect(user(userModerator.id));
    const reply = await subscribeEntity(socket, "userService", victim.id);
    expect(JSON.stringify(reply)).not.toContain("victim@secret.example");
    socket.close();
  });

  it("takes an https avatar only", async () => {
    const self = as(users.regular.id);
    for (const image of [
      "http://tracker.example.com/pixel.png",
      "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=",
      "javascript:alert(1)",
    ]) {
      expect(
        await codeOf(self.userService.updateUser({ id: users.regular.id, data: { image } })),
      ).toBe("VALIDATION");
    }
    expect(
      await self.userService.updateUser({
        id: users.regular.id,
        data: { image: "https://cdn.example.com/avatar.png" },
      }),
    ).toMatchObject({ image: "https://cdn.example.com/avatar.png" });
    const stored = await testPrisma.user.findUniqueOrThrow({ where: { id: users.regular.id } });
    expect(stored.image).toBe("https://cdn.example.com/avatar.png");
  });

  it("replaces a user's grants through adminUpdate and refreshes their open sockets", async () => {
    const target = await app.connect(user(users.regular.id));
    expect(target.hello.serviceAccess).toEqual({ userService: "Read" });
    app.frames.clear();

    const updated = await as(users.admin.id).userService.adminUpdate({
      id: users.regular.id,
      data: { serviceAccess: { chatService: "Moderate" } },
    });
    expect(updated.serviceAccess).toEqual({ chatService: "Moderate" });

    const frame = await app.frames.waitFor({ event: "qd:access", userId: users.regular.id });
    expect(frame.data).toMatchObject({
      serviceAccess: { chatService: "Moderate", userService: "Read" },
    });
    target.close();
  });

  it("writes grants only for a caller whose own userService grant is Admin", async () => {
    // Admin on every other service, Moderate on userService: not enough
    const chatAdmin = await createTestUser({
      serviceAccess: { chatService: "Admin", userService: "Moderate" },
    });
    expect(
      await codeOf(
        as(chatAdmin.id).userService.adminUpdate({
          id: users.regular.id,
          data: { serviceAccess: { chatService: "Admin" } },
        }),
      ),
    ).toBe("FORBIDDEN");
    // the user themself holds Admin on their own row, which is not a grant
    expect(
      await codeOf(
        as(users.regular.id).userService.adminUpdate({
          id: users.regular.id,
          data: { serviceAccess: { userService: "Admin" } },
        }),
      ),
    ).toBe("FORBIDDEN");
    const stored = await testPrisma.user.findUniqueOrThrow({ where: { id: users.regular.id } });
    expect(stored.serviceAccess).toBeNull();
  });

  /** The user's grants as they are stored. */
  async function storedGrants(id: string): Promise<unknown> {
    return (await testPrisma.user.findUniqueOrThrow({ where: { id } })).serviceAccess;
  }

  it("changes single grants through adminSetGrants, keeps the others, and refreshes open sockets", async () => {
    // a grant on a service the app no longer has stays too, until it is named
    const target = await createTestUser({
      serviceAccess: { messageService: "Moderate", goneService: "Admin" },
    });
    const socket = await app.connect(user(target.id));
    app.frames.clear();
    const { adminSetGrants } = as(users.admin.id).userService;

    const first = await adminSetGrants({
      id: target.id,
      changes: { chatService: "Read", documentService: "Moderate", pushService: "Admin" },
    });
    const granted = {
      messageService: "Moderate",
      goneService: "Admin",
      chatService: "Read",
      documentService: "Moderate",
      pushService: "Admin",
    };
    expect(first.serviceAccess).toEqual(granted);
    const frame = await app.frames.waitFor({ event: "qd:access", userId: target.id });
    expect(frame.data).toMatchObject({ serviceAccess: granted });

    await adminSetGrants({ id: target.id, changes: { goneService: null, chatService: null } });
    expect(await storedGrants(target.id)).toEqual({
      messageService: "Moderate",
      documentService: "Moderate",
      pushService: "Admin",
    });
    socket.close();
  });

  it("keeps both of two grant changes made at the same time", async () => {
    const { adminSetGrants } = as(users.admin.id).userService;
    await Promise.all([
      adminSetGrants({ id: users.regular.id, changes: { chatService: "Read" } }),
      adminSetGrants({ id: users.regular.id, changes: { documentService: "Admin" } }),
    ]);
    expect(await storedGrants(users.regular.id)).toEqual({
      chatService: "Read",
      documentService: "Admin",
    });
  });

  it("takes away a stored value that is no level", async () => {
    await testPrisma.user.update({
      where: { id: users.regular.id },
      data: { serviceAccess: { documentService: "Owner", messageService: "Read" } },
    });
    await as(users.admin.id).userService.adminSetGrants({
      id: users.regular.id,
      changes: { documentService: null },
    });
    expect(await storedGrants(users.regular.id)).toEqual({ messageService: "Read" });
  });

  it("shows a stored value that is no level, and drops it with a save of another right", async () => {
    const stored = { documentService: "Owner", messageService: "Read" };
    await testPrisma.user.update({
      where: { id: users.regular.id },
      data: { serviceAccess: stored },
    });
    const socket = await app.connect(user(users.admin.id));
    expect(await subscribeEntity(socket, "userService", users.regular.id)).toMatchObject({
      ok: true,
      r: [{ ok: true, d: { id: users.regular.id, serviceAccess: stored } }],
    });
    socket.close();

    const granted = { messageService: "Read", chatService: "Read" };
    const answer = await as(users.admin.id).userService.adminSetGrants({
      id: users.regular.id,
      changes: { chatService: "Read" },
    });
    expect(answer.serviceAccess).toEqual(granted);
    expect(await storedGrants(users.regular.id)).toEqual(granted);
  });

  it("refuses adminSetGrants to whoever is no person with a userService Admin grant", async () => {
    const chatAdmin = await createTestUser({
      serviceAccess: { chatService: "Admin", userService: "Moderate" },
    });
    for (const caller of [
      user(chatAdmin.id),
      // Admin on their own row, which is not a grant
      user(users.regular.id),
      // an agent, whoever it acts for
      agent(users.admin.id),
    ]) {
      expect(
        await codeOf(
          app.as(caller).userService.adminSetGrants({
            id: users.regular.id,
            changes: { userService: "Admin" },
          }),
        ),
      ).toBe("FORBIDDEN");
    }
    expect(await storedGrants(users.regular.id)).toBeNull();
  });
});

describe("UserService live sign-ins", () => {
  it("tells a user's own socket the address a later sign-in verifies", async () => {
    // a first sign-in without a verified address: the user gets the placeholder
    const userId = await signIn(
      signInProfile("discord-later", "later@example.com", false),
      "discord",
    );
    if (userId === null) throw new Error("expected a user");
    const socket = await app.connect(user(userId));
    // their own row, where they hold Admin: the email is sent
    expect(await subscribeEntity(socket, "userService", userId)).toMatchObject({
      ok: true,
      r: [{ ok: true, d: { id: userId, email: "discord-later@discord.local" } }],
    });
    app.frames.clear();

    // the same account signs in again, its provider now verifying the address
    expect(await signIn(signInProfile("discord-later", "later@example.com", true), "discord")).toBe(
      userId,
    );

    const frame = await app.frames.waitFor({ event: "qd:e", userId });
    expect(frame.data).toMatchObject({
      s: "userService",
      id: userId,
      d: { email: "later@example.com" },
    });
    socket.close();
  });
});

describe("UserService delete (adminDelete): the user's rows in every service go first", () => {
  /** A chat's members (user id: level) and its kept count, or null for a chat that is gone. */
  async function membersOf(
    chatId: string,
  ): Promise<{ readonly levels: Record<string, string>; readonly count: number } | null> {
    const chat = await testPrisma.chat.findUnique({
      where: { id: chatId },
      select: { memberCount: true, members: { select: { userId: true, level: true } } },
    });
    if (chat === null) return null;
    return {
      levels: Object.fromEntries(chat.members.map((member) => [member.userId, member.level])),
      count: chat.memberCount,
    };
  }

  /** Deletes the user as a service-wide Admin does on the admin screens. */
  async function deleteUser(userId: string): Promise<void> {
    expect(await as(users.admin.id).userService.adminDelete({ id: userId })).toBeNull();
  }

  it("deletes the chats only they are in, and gives a chat they leave without an Admin one", async () => {
    const [doomed, ann, bo, cy] = await Promise.all([
      createTestUser(),
      createTestUser(),
      createTestUser(),
      createTestUser(),
    ]);
    // nobody else: the chat goes, with its messages
    const alone = await createTestChat({ members: [{ userId: doomed.id }] });
    await createTestMessage({ chatId: alone.id, authorId: doomed.id });
    // its only Admin: the first Moderate becomes Admin, though a Read member joined first
    const moderated = await createTestChat({
      members: [
        { userId: doomed.id },
        { userId: ann.id, level: "Read" },
        { userId: bo.id, level: "Moderate" },
        { userId: cy.id, level: "Moderate" },
      ],
    });
    // its only Admin, nobody above Read left: the first Read member becomes Admin
    const readers = await createTestChat({
      members: [{ userId: doomed.id }, { userId: ann.id }, { userId: cy.id }].map((member, i) =>
        i === 0 ? member : { ...member, level: "Read" as const },
      ),
    });
    // another Admin stays: nobody is promoted
    const shared = await createTestChat({
      members: [{ userId: ann.id }, { userId: doomed.id, level: "Admin" }, { userId: bo.id }],
    });
    // a member below Admin only leaves
    const joined = await createTestChat({
      members: [{ userId: ann.id }, { userId: doomed.id, level: "Read" }],
    });
    // nobody else, whatever their level there: the chat goes too
    const lounge = await createTestChat({ members: [{ userId: doomed.id, level: "Read" }] });
    await createTestMessage({ chatId: lounge.id, authorId: doomed.id });

    await deleteUser(doomed.id);

    expect(await membersOf(alone.id)).toBeNull();
    expect(await testPrisma.message.count({ where: { chatId: alone.id } })).toBe(0);
    expect(await membersOf(moderated.id)).toEqual({
      levels: { [ann.id]: "Read", [bo.id]: "Admin", [cy.id]: "Moderate" },
      count: 3,
    });
    expect(await membersOf(readers.id)).toEqual({
      levels: { [ann.id]: "Admin", [cy.id]: "Read" },
      count: 2,
    });
    expect(await membersOf(shared.id)).toEqual({
      levels: { [ann.id]: "Admin", [bo.id]: "Read" },
      count: 2,
    });
    expect(await membersOf(joined.id)).toEqual({ levels: { [ann.id]: "Admin" }, count: 1 });
    expect(await membersOf(lounge.id)).toBeNull();
    expect(await testPrisma.message.count({ where: { chatId: lounge.id } })).toBe(0);
  });

  it("looks after every chat they are in, past the first page of them", async () => {
    const [doomed, ann] = await Promise.all([createTestUser(), createTestUser()]);
    // a page of chats only they are in (1,000), and one more, at either level
    const lone = await testPrisma.chat.createManyAndReturn({
      data: Array.from({ length: 1_001 }, (_, i) => ({ title: `Alone ${i}`, memberCount: 1 })),
      select: { id: true },
    });
    await testPrisma.chatMember.createMany({
      data: lone.map((chat, i) => ({
        chatId: chat.id,
        userId: doomed.id,
        level: i % 2 === 0 ? "Admin" : "Read",
      })),
    });
    // and one they share with a Read member, made last
    const shared = await createTestChat({
      members: [{ userId: doomed.id }, { userId: ann.id, level: "Read" }],
    });

    await deleteUser(doomed.id);

    expect(
      await testPrisma.chat.count({ where: { id: { in: lone.map((chat) => chat.id) } } }),
    ).toBe(0);
    expect(await membersOf(shared.id)).toEqual({ levels: { [ann.id]: "Admin" }, count: 1 });
  });

  // ── quickdraw-game:start ──
  it("keeps a game world's chat, and makes nobody its Admin", async () => {
    const [doomed, ann] = await Promise.all([createTestUser(), createTestUser()]);
    // a service-wide Admin made them the Admin of two worlds' chats: one
    // with a Read member, one they alone are in; and they alone joined a third
    const talked = await createTestChat({
      members: [{ userId: doomed.id }, { userId: ann.id, level: "Read" }],
    });
    const quiet = await createTestChat({ members: [{ userId: doomed.id }] });
    const lobby = await createTestChat({ members: [{ userId: doomed.id, level: "Read" }] });
    await testPrisma.gameWorld.createMany({
      data: [
        { slug: "talked", name: "Talked", chatId: talked.id },
        { slug: "quiet", name: "Quiet", chatId: quiet.id },
        { slug: "lobby", name: "Lobby", chatId: lobby.id },
      ],
    });

    await deleteUser(doomed.id);

    expect(await membersOf(talked.id)).toEqual({ levels: { [ann.id]: "Read" }, count: 1 });
    expect(await membersOf(quiet.id)).toEqual({ levels: {}, count: 0 });
    expect(await membersOf(lobby.id)).toEqual({ levels: {}, count: 0 });
  });
  // ── quickdraw-game:end ──

  /** A chat as a user's myChats list last heard it: every delta for it, merged. */
  function listed(userId: string, chatId: string): Partial<ChatListItem> {
    let item: Partial<ChatListItem> = {};
    for (const frame of app.frames<"qd:c", CollectionFrame<ChatListItem>>({
      event: "qd:c",
      userId,
    })) {
      const { c, scope, deltas } = frame.data;
      if (c !== "myChats" || scope !== userId) continue;
      for (const delta of deltas) {
        if ((delta.t === "added" || delta.t === "updated") && delta.item.id === chatId) {
          item = delta.item;
        } else if (delta.t === "patched" && delta.id === chatId) {
          item = { ...item, ...delta.d };
        }
      }
    }
    return item;
  }

  it("tells the other members' lists the chat's new count and its latest activity", async () => {
    const doomed = await createTestUser();
    const chat = await createTestChat({
      members: [{ userId: users.regular.id }, { userId: doomed.id, level: "Read" }],
    });
    const first = await as(users.regular.id).messageService.postMessage({
      chatId: chat.id,
      text: "first",
    });
    // the user's message, the chat's latest activity
    await as(doomed.id).messageService.postMessage({ chatId: chat.id, text: "latest" });
    const { createdAt: firstAt } = await testPrisma.message.findUniqueOrThrow({
      where: { id: first.id },
      select: { createdAt: true },
    });
    const socket = await app.connect(user(users.regular.id));
    expect(await subscribeScope(socket, "chatService", "myChats", users.regular.id)).toMatchObject({
      ok: true,
    });
    app.frames.clear();

    await deleteUser(doomed.id);

    await vi.waitFor(() => {
      expect(listed(users.regular.id, chat.id)).toMatchObject({
        memberCount: 1,
        lastMessageAt: firstAt.toISOString(),
      });
    });
    socket.close();
  });

  it("tells a socket holding the user's message or document that it is gone", async () => {
    const doomed = await createTestUser();
    const chat = await createTestChat({
      members: [{ userId: users.regular.id }, { userId: doomed.id, level: "Read" }],
    });
    const message = await as(doomed.id).messageService.postMessage({
      chatId: chat.id,
      text: "soon gone",
    });
    const document = await as(doomed.id).documentService.create({ title: "Theirs" });
    await as(doomed.id).documentService.share({
      id: document.id,
      userId: users.regular.id,
      level: "Read",
    });
    const socket = await app.connect(user(users.regular.id));
    for (const [service, id] of [
      ["messageService", message.id],
      ["documentService", document.id],
    ] as const) {
      expect(await subscribeEntity(socket, service, id)).toMatchObject({
        ok: true,
        r: [{ ok: true, d: { id } }],
      });
    }
    app.frames.clear();

    await deleteUser(doomed.id);

    for (const [service, id] of [
      ["messageService", message.id],
      ["documentService", document.id],
    ] as const) {
      const frame = await app.frames.waitFor({
        event: "qd:e",
        userId: users.regular.id,
        where: ({ data }) => data.s === service && data.id === id,
      });
      expect(frame.data).toMatchObject({ t: "r", s: service, id });
    }
    socket.close();
  });

  it("ends the user's open sockets once the delete committed", async () => {
    const doomed = await createTestUser();
    const socket = await app.connect(user(doomed.id));
    const ended = new Promise<string>((resolve) => {
      socket.socket.once("disconnect", resolve);
    });

    await deleteUser(doomed.id);

    expect(await ended).toBe("io server disconnect");
  });

  it("deletes their push subscriptions", async () => {
    const doomed = await createTestUser();
    await testPrisma.pushSubscription.create({
      data: {
        userId: doomed.id,
        endpoint: "https://push.example.com/doomed",
        p256dh: "k",
        auth: "a",
      },
    });

    await deleteUser(doomed.id);

    expect(await testPrisma.pushSubscription.count({ where: { userId: doomed.id } })).toBe(0);
  });
  // ── quickdraw-experimental:start ──

  it("deletes what they have chosen on the page with every input, and tells whoever has it open", async () => {
    const doomed = await createTestUser();
    const { id } = await as(doomed.id).inputsService.open({});
    // whoever looks after the service may read each of them, and stays
    const keeper = await createTestUser({ serviceAccess: { inputsService: "Admin" } });
    const socket = await app.connect(user(keeper.id));
    expect(await subscribeEntity(socket, "inputsService", id)).toMatchObject({
      ok: true,
      r: [{ ok: true, d: { id } }],
    });
    app.frames.clear();

    await deleteUser(doomed.id);

    const frame = await app.frames.waitFor({
      event: "qd:e",
      userId: keeper.id,
      where: ({ data }) => data.s === "inputsService" && data.id === id,
    });
    expect(frame.data).toMatchObject({ t: "r", s: "inputsService", id });
    expect(await testPrisma.inputs.count({ where: { id } })).toBe(0);
    socket.close();
  });
  // ── quickdraw-experimental:end ──
});

describe("UserService access matrix", () => {
  it("admits each method's callers", async () => {
    const [self, other] = await Promise.all([createTestUser(), createTestUser()]);
    await describeAccessMatrix(app, {
      service: userService,
      principals: {
        self: user(self.id),
        other: user(other.id),
        userAdmin: user(users.admin.id),
        // an agent acting for the userService Admin: it reads users and edits
        // profiles (updateUser), and through the admin kit creates, edits
        // (grants included, by either method) and deletes none (kinds: ["user"])
        agentAdmin: agent(users.admin.id),
      },
      cases: [
        { method: "getMe", input: {}, allow: ["self", "other", "userAdmin", "agentAdmin"] },
        {
          method: "updateUser",
          input: { id: self.id, data: { image: "https://example.com/a.png" } },
          allow: ["self", "userAdmin", "agentAdmin"],
        },
        {
          method: "adminCreate",
          input: ({ name }) => ({ data: { email: `created-by-${name}@test.com` } }),
          allow: ["userAdmin"],
        },
        {
          label: "adminUpdate (the user's grants)",
          method: "adminUpdate",
          input: { id: self.id, data: { serviceAccess: {} } },
          allow: ["userAdmin"],
        },
        {
          method: "adminSetGrants",
          input: { id: self.id, changes: { chatService: "Read" } },
          allow: ["userAdmin"],
        },
        {
          method: "adminDelete",
          input: async () => ({ id: (await createTestUser()).id }),
          allow: ["userAdmin"],
        },
        { method: "adminGet", input: { id: self.id }, allow: ["userAdmin", "agentAdmin"] },
        { method: "adminList", input: {}, allow: ["userAdmin", "agentAdmin"] },
        { method: "adminMeta", input: {}, allow: ["userAdmin", "agentAdmin"] },
        {
          method: "adminSubscribers",
          input: { id: self.id },
          allow: ["userAdmin", "agentAdmin"],
        },
        { method: "adminReemit", input: { id: self.id }, allow: ["userAdmin", "agentAdmin"] },
      ],
    });
  });
});
