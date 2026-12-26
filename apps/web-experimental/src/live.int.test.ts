// What the page says, against the real server: nobody signed in, somebody and
// their chats as these change elsewhere, and a session that ends.
import { createQuickdrawConnection } from "@fitzzero/quickdraw-core/client/core";
import { afterAll, beforeAll, expect, it, onTestFinished, vi } from "vitest";
import { createTestChat } from "../../api/src/__tests__/factories/chat-factory";
import { createTestUser } from "../../api/src/__tests__/factories/user-factory";
import { type ApiTestApp, startTestApp, user } from "../../api/src/__tests__/utils/app";
import { type Seen, follow } from "./live";

let app: ApiTestApp;
beforeAll(async () => {
  app = await startTestApp();
});
afterAll(async () => {
  await app.close();
});

/** Opens the page's connection as this user, or as nobody. Answers with what the page says last. */
function open(userId: string | null): () => Seen | undefined {
  const connection = createQuickdrawConnection({
    url: app.url,
    auth: userId === null ? undefined : { principal: user(userId) },
  });
  let last: Seen | undefined;
  follow(connection, (seen) => {
    last = seen;
  });
  connection.open();
  onTestFinished(() => {
    connection.close();
  });
  return () => last;
}

it("says that nobody is signed in", async () => {
  const last = open(null);
  await vi.waitFor(() => {
    expect(last()).toEqual({ is: "signed out" });
  });
});

it("follows the name and the number of chats", async () => {
  const [ada, bo] = [await createTestUser({ name: "Ada" }), await createTestUser()];
  await createTestChat({ members: [{ userId: ada.id }] });
  const last = open(ada.id);
  await vi.waitFor(() => {
    expect(last()).toEqual({ is: "signed in", name: "Ada", chats: 1 });
  });

  // somebody else opens a chat with her, and she gets a new name in another tab
  const members = [{ userId: ada.id, level: "Read" as const }];
  const { id } = await app.as(user(bo.id)).chatService.createChat({ title: "Two", members });
  await app.as(user(ada.id)).userService.updateUser({ id: ada.id, data: { name: "Ada L" } });
  await vi.waitFor(() => {
    expect(last()).toEqual({ is: "signed in", name: "Ada L", chats: 2 });
  });

  await app.as(user(bo.id)).chatService.removeUser({ id, userId: ada.id });
  await vi.waitFor(() => {
    expect(last()).toEqual({ is: "signed in", name: "Ada L", chats: 1 });
  });
});

it("says so when the server ends the session", async () => {
  const ada = await createTestUser({ name: "Ada" });
  const last = open(ada.id);
  await vi.waitFor(() => {
    expect(last()).toEqual({ is: "signed in", name: "Ada", chats: 0 });
  });
  app.server.access.disconnectUser(ada.id);
  await vi.waitFor(() => {
    expect(last()).toEqual({ is: "signed out" });
  });
});

it("doesn't ask for a sign-in when the server speaks a newer protocol", async () => {
  const connection = createQuickdrawConnection({ url: app.url });
  connection.socket.auth = { qd: { protocol: 0, client: "0.0.0" } };
  onTestFinished(() => {
    connection.close();
  });
  let last: Seen | undefined;
  follow(connection, (seen) => {
    last = seen;
  });
  connection.open();
  await vi.waitFor(() => {
    expect(connection.getState().refusal?.code).toBe("PROTOCOL_MISMATCH");
  });
  expect(last).toEqual({ is: "failed" });
});
