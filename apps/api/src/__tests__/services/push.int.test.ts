// The push service as this app has it: who may call it, that a browser's subscription gets a test, and who
// hears of a new message. How quickdraw's push kit sends, and what it refuses, its own tests say.
import { afterAll, beforeAll, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { describeAccessMatrix } from "@fitzzero/quickdraw-core/testing";
import { testPrisma, resetDatabase, seedTestUsers } from "@project/db/testing";
import { pushService } from "../../services/push-subscription/index.js";
import { agent, startTestApp, user, type ApiTestApp } from "../utils/app.js";
import { createTestChat } from "../factories/chat-factory.js";

/** What went out, in the place of a push service (cleared per test). */
const sends = vi.hoisted((): { endpoint: string; payload: unknown }[] => []);
vi.mock("../../services/push-subscription/index.js", async () => {
  const { push } = await import("@fitzzero/quickdraw-core/server");
  const { pushContract } = await import("@project/shared");
  const { qd } = await import("../../quickdraw.js");
  const transport = ({ endpoint }: { endpoint: string }, payload: string): Promise<void> => {
    sends.push({ endpoint, payload: JSON.parse(payload) });
    return Promise.resolve();
  };
  return { pushService: qd.defineService(pushContract, push.service(pushContract, { transport })) };
});

const KEYS = { p256dh: "test-p256dh-key", auth: "test-auth-secret" };
/** The address of somebody's browser at its push service. */
const at = (name: string): string => `https://fcm.googleapis.com/fcm/send/${name}`;

let app: ApiTestApp;
let users: Awaited<ReturnType<typeof seedTestUsers>>;

beforeAll(async () => {
  app = await startTestApp();
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await resetDatabase();
  users = await seedTestUsers();
  sends.length = 0;
});

it("sends a test to a browser from when it's switched on until it's switched off", async () => {
  const connection = await app.connect(user(users.regular.id));
  onTestFinished(() => {
    connection.close();
  });
  const { subscribePush, sendTestPush, unsubscribePush } = connection.call.pushService;

  await subscribePush({ endpoint: at("mine"), keys: KEYS });
  expect(await sendTestPush({})).toEqual({ sent: 1 });
  expect(sends).toMatchObject([{ endpoint: at("mine"), payload: { title: "Test notification" } }]);

  await unsubscribePush({ endpoint: at("mine") });
  expect(await sendTestPush({})).toEqual({ sent: 0 });
  expect(sends).toHaveLength(1);
});

describe("a new message", () => {
  /** A chat of all three, each with a browser. The moderator has the app open. */
  async function chatOfAll(): Promise<string> {
    const everybody = [users.admin, users.regular, users.moderator];
    const chat = await createTestChat({
      title: "Push Chat",
      members: everybody.map(({ id }) => ({ userId: id })),
    });
    await testPrisma.pushSubscription.createMany({
      data: everybody.map(({ id }) => ({ userId: id, endpoint: at(id), ...KEYS })),
    });
    const connection = await app.connect(user(users.moderator.id));
    onTestFinished(() => {
      connection.close();
    });
    return chat.id;
  }

  it("notifies the members who don't have the app open, and never its author", async () => {
    vi.stubEnv("VAPID_PUBLIC_KEY", "any");
    onTestFinished(() => {
      vi.unstubAllEnvs();
    });
    const chatId = await chatOfAll();
    await app
      .as(user(users.admin.id))
      .messageService.postMessage({ chatId, text: "Hello offline friends" });

    // It goes out after the post has answered
    await vi.waitFor(() => {
      expect(sends).not.toEqual([]);
    });
    const author = await testPrisma.user.findUniqueOrThrow({ where: { id: users.admin.id } });
    expect(sends).toHaveLength(1);
    expect(sends[0]?.endpoint).toBe(at(users.regular.id));
    expect(sends[0]?.payload).toMatchObject({
      title: "Push Chat",
      body: `${author.name}: Hello offline friends`,
      url: `/chats/${chatId}`,
      tag: `chat-${chatId}`,
    });
  });
});

describe("PushService access matrix", () => {
  it("admits each method's callers", async () => {
    // an endpoint the admin screens read, and one of its own for each cell that deletes one
    let made = 0;
    const endpoint = async (): Promise<{ id: string }> => {
      made += 1;
      return testPrisma.pushSubscription.create({
        data: {
          userId: users.regular.id,
          endpoint: `https://fcm.googleapis.com/fcm/send/row-${made}`,
          ...KEYS,
        },
        select: { id: true },
      });
    };
    const endpointRow = await endpoint();
    const doomed = endpoint;

    await describeAccessMatrix(app, {
      service: pushService,
      principals: {
        user: user(users.regular.id),
        pushAdmin: { ...user(users.admin.id), serviceAccess: { pushService: "Admin" } },
        // agents acting for those two (the MCP server's kind): refused on every
        // method (kinds: ["user"]), whatever their grants
        agent: agent(users.regular.id),
        agentAdmin: { ...agent(users.admin.id), serviceAccess: { pushService: "Admin" } },
      },
      cases: [
        {
          method: "subscribePush",
          input: { endpoint: "https://fcm.googleapis.com/fcm/send/matrix", keys: KEYS },
          allow: ["user", "pushAdmin"],
        },
        {
          method: "unsubscribePush",
          input: { endpoint: "https://fcm.googleapis.com/fcm/send/matrix" },
          allow: ["user", "pushAdmin"],
        },
        { method: "sendTestPush", input: {}, allow: ["user", "pushAdmin"] },
        { method: "adminList", input: {}, allow: ["pushAdmin"] },
        { method: "adminGet", input: { id: endpointRow.id }, allow: ["pushAdmin"] },
        { method: "adminDelete", input: doomed, allow: ["pushAdmin"] },
        { method: "adminMeta", input: {}, allow: ["pushAdmin"] },
        { method: "adminSubscribers", input: { id: endpointRow.id }, allow: ["pushAdmin"] },
        { method: "adminReemit", input: { id: endpointRow.id }, allow: ["pushAdmin"] },
      ],
    });
  });
});
