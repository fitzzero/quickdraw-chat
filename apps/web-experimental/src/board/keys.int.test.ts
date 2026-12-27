// What a person sees of the keys for their agents, against the real server.
import { createQuickdrawConnection } from "@fitzzero/quickdraw-core/client/core";
import { testPrisma } from "@project/db/testing";
import { afterAll, beforeAll, expect, it, onTestFinished, vi } from "vitest";
import { createTestUser } from "../../../api/src/__tests__/factories/user-factory";
import { type ApiTestApp, startTestApp, user } from "../../../api/src/__tests__/utils/app";
import { Keys, type Seen } from "./keys";
import { ago, dateOf } from "./words";

let app: ApiTestApp;
beforeAll(async () => {
  app = await startTestApp();
});
afterAll(async () => {
  await app.close();
});

/** Opens somebody's list. */
async function open() {
  const { id } = await createTestUser({ name: "Ada" });
  const connection = createQuickdrawConnection({ url: app.url, auth: { principal: user(id) } });
  const keys = new Keys(connection);
  let last: Seen | undefined;
  connection.open();
  const stop = keys.follow((seen) => {
    last = seen;
  });
  onTestFinished(() => {
    stop();
    connection.close();
  });
  const says = (what: unknown) =>
    vi.waitFor(() => {
      const now =
        last?.is === "there" ? last.rows.map(({ name, about }) => [name, about]) : last?.is;
      expect(now).toEqual(what);
    });
  return { keys, says };
}

it("makes a key, says when it was used, and takes it back", async () => {
  const { keys, says } = await open();
  await says([]);
  const lines = await keys.make("My PC");
  expect(lines).toMatch(/^BOARD_URL=http:\/\/localhost:4000\nBOARD_KEY=board_\S{80,}$/u);
  const ends = `ends ${dateOf(Date.now() + 30 * 86_400_000, Date.now())}`;
  await says([["My PC", `Never used · ${ends}`]]);

  const { id } = await testPrisma.boardKey.findFirstOrThrow();
  const lastUsedAt = new Date(Date.now() - 5 * 60_000);
  await testPrisma.boardKey.update({ where: { id }, data: { lastUsedAt } });
  await keys.make("Another");
  await says([
    ["Another", `Never used · ${ends}`],
    ["My PC", `Last used: ${ago(0, 5 * 60_000)} · ${ends}`],
  ]);
  await keys.takeBack(id);
  await says([["Another", `Never used · ${ends}`]]);
});

it("says when the server takes no keys", async () => {
  vi.stubEnv("API_URL", "https://dev.example.com");
  onTestFinished(() => {
    vi.unstubAllEnvs();
  });
  const { says } = await open();
  await says("off");
});
