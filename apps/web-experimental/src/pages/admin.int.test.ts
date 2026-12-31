// Which services somebody may look after, against the real server: as their rights come and go.
import {
  type QuickdrawConnection,
  createQuickdrawConnection,
} from "@fitzzero/quickdraw-core/client/core";
import { type AccessLevel, contracts } from "@project/shared";
import { afterAll, beforeAll, expect, it, onTestFinished, vi } from "vitest";
import { createTestUser } from "../../../api/src/__tests__/factories/user-factory";
import { type ApiTestApp, startTestApp, user } from "../../../api/src/__tests__/utils/app";
import { type Services, watchServices } from "./admin";

type Rights = Record<string, AccessLevel>;
let app: ApiTestApp;
beforeAll(async () => {
  app = await startTestApp();
});
afterAll(async () => {
  await app.close();
});

const isReply = (one: unknown): one is (answer: object) => void => typeof one === "function";
/** Counts the questions of all pages from now on, and gives no good answer to them for as long as it's away. */
function server(isAway = false) {
  const now = { isAway, asked: 0, isOver: false };
  app.server.io.on("connection", (socket) => {
    socket.use(([event, , reply], next) => {
      const isMeant = !now.isOver && event === "qd:call";
      if (isMeant) now.asked += 1;
      if (!isMeant || !now.isAway || !isReply(reply)) next();
      else reply({ ok: false, e: { code: "INTERNAL", message: "The database is away" } });
    });
  });
  onTestFinished(() => {
    now.isOver = true;
  });
  return now;
}

/** What the page of somebody with these rights knows, now and until now. */
async function open(serviceAccess: Rights) {
  const { id } = await createTestUser({ serviceAccess });
  const connection: QuickdrawConnection = createQuickdrawConnection({
    url: app.url,
    auth: { principal: user(id) },
  });
  onTestFinished(() => {
    connection.close();
  });
  const told: Services[] = [];
  const { again } = watchServices(connection, (services) => {
    told.push(services);
  });
  // Nobody knows any rights yet
  expect(told).toEqual([]);
  connection.open();
  return { id, connection, told, again };
}
type Page = Awaited<ReturnType<typeof open>>;
/** By now, it knows all of them, and they're called this. */
const says = ({ told }: Page, ...names: readonly string[]): Promise<void> =>
  vi.waitFor(() => {
    const { all, isAsking } = told.at(-1) ?? {};
    expect({ names: all?.map(({ name }) => name), isAsking }).toEqual({ names, isAsking: false });
  });
/** Somebody who looks after the people gives these rights to somebody, in the place of all others. */
async function give({ id }: Page, serviceAccess: Rights): Promise<void> {
  const boss = await createTestUser({ serviceAccess: { userService: "Admin" } });
  await app.as(user(boss.id)).userService.adminUpdate({ id, data: { serviceAccess } });
}

it("has none for somebody without a right, and asks for nothing then", async () => {
  const line = server();
  await says(await open({}));
  // Whoever only reads or moderates looks after nothing
  await says(await open({ chatService: "Moderate", userService: "Read" }));
  expect(line.asked).toBe(0);
});

it("has the one that somebody has a right to", async () => {
  const page = await open({ chatService: "Admin", userService: "Read" });
  await says(page, "Chats");
  expect(page.told.at(-1)?.all).toEqual([{ id: "chatService", name: "Chats" }]);
});

it("has all of them in the order of the standard app, asks each once, and tells them together", async () => {
  const line = server();
  const names = Object.keys(contracts);
  // This one has no screen for whoever looks after it
  const every = names.filter((name) => name !== "inputsService");
  const page = await open(Object.fromEntries(names.map((name) => [name, "Admin"])));
  await vi.waitFor(() => {
    expect(page.told.at(-1)?.all?.map(({ id }) => id)).toEqual(every);
  });
  expect(page.told.filter(({ all }) => all !== undefined && all.length < every.length)).toEqual([]);
  expect(line.asked).toBe(every.length);
});

it("hears of a right that comes, of one that goes, and of one that comes back", async () => {
  const page = await open({});
  await says(page);
  await give(page, { chatService: "Admin" });
  await says(page, "Chats");
  await give(page, { chatService: "Admin", userService: "Admin" });
  await says(page, "Chats", "Users");
  // Nobody has seen an empty page in between
  const since = page.told.findIndex(({ all }) => all?.length === 1);
  expect(page.told.slice(since).every(({ all }) => (all?.length ?? 0) > 0)).toBe(true);
  await give(page, { userService: "Admin" });
  await says(page, "Users");
  await give(page, {});
  await says(page);
  await give(page, { chatService: "Admin" });
  await says(page, "Chats");
});

it("says why nobody knows them, and asks again when somebody wants that", async () => {
  const line = server(true);
  const page = await open({ chatService: "Admin", userService: "Admin" });
  await vi.waitFor(() => {
    expect(page.told.at(-1)).toMatchObject({ isAsking: false, error: { code: "INTERNAL" } });
  });
  expect(page.told.at(-1)?.all).toBeUndefined();
  line.isAway = false;
  page.again();
  await says(page, "Chats", "Users");
});

it("asks again by itself after a lost connection, and what is there stays meanwhile", async () => {
  const line = server(true);
  const page = await open({ chatService: "Admin" });
  await vi.waitFor(() => {
    expect(page.told.at(-1)?.error).toBeDefined();
  });
  line.isAway = false;
  page.connection.socket.io.engine.close();
  // It rests for a moment before it tries again
  await vi.waitFor(() => says(page, "Chats"), { timeout: 10_000 });
  const since = page.told.length;
  const { asked } = line;
  page.connection.socket.io.engine.close();
  await vi.waitFor(
    () => {
      expect(page.connection.getState()).toMatchObject({
        status: "connected",
        reconnecting: false,
      });
    },
    { timeout: 10_000 },
  );
  // quickdraw waits up to two seconds with that, so not all pages ask at once
  await vi.waitFor(
    () => {
      expect(line.asked).toBeGreaterThan(asked);
    },
    { timeout: 10_000 },
  );
  await says(page, "Chats");
  expect(page.told.slice(since).filter(({ all }) => all?.length !== 1)).toEqual([]);
});
