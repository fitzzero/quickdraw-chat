// A watched query against the real server: each change is told, a lost connection loses nothing, and
// whoever has gone hears nothing more.
import { createQuickdrawConnection } from "@fitzzero/quickdraw-core/client/core";
import { testDb } from "@project/db/testing";
import { GLOBAL_WORLD_ID } from "@project/shared";
import { afterAll, beforeAll, expect, it, onTestFinished, vi } from "vitest";
import { createTestUser } from "../../api/src/__tests__/factories/user-factory";
import { type ApiTestApp, startTestApp } from "../../api/src/__tests__/utils/app";
import { type Runs, watchRuns } from "./pages/scores";
import { type Answer, watchQuery } from "./watched";

let app: ApiTestApp;
beforeAll(async () => {
  app = await startTestApp();
});
afterAll(async () => {
  await app.close();
});

/** Somebody finishes a run, as the game writes that. */
async function runs(name: string, bestLength: number): Promise<void> {
  const known = await testDb.user.findFirst({ where: { name } });
  const userId = (known ?? (await createTestUser({ name }))).id;
  const worldId = GLOBAL_WORLD_ID;
  await testDb.gameScore.upsert({
    where: { worldId_userId: { worldId, userId } },
    create: { worldId, userId, bestLength },
    update: { bestLength },
  });
}
async function world(): Promise<void> {
  await testDb.gameWorld.create({ data: { id: GLOBAL_WORLD_ID, slug: "global", name: "World" } });
}

/** Nobody has to be signed in for the best runs. */
function connect() {
  const connection = createQuickdrawConnection({ url: app.url });
  onTestFinished(() => {
    connection.close();
  });
  return connection;
}
function open() {
  const connection = connect();
  const told: Runs[] = [];
  const watching = watchRuns(connection, (answer) => {
    told.push(answer);
  });
  connection.open();
  const last = (): unknown => told.at(-1)?.data?.map(({ name, bestLength }) => [name, bestLength]);
  return { connection, told, watching, last };
}

it("tells what is there, and each change of it", async () => {
  await world();
  await runs("Ada", 40);
  const { last } = open();
  await vi.waitFor(() => {
    expect(last()).toEqual([["Ada", 40]]);
  });
  await runs("Ben", 90);
  await vi.waitFor(() => {
    expect(last()).toEqual([
      ["Ben", 90],
      ["Ada", 40],
    ]);
  });
});

it("asks once for many changes at the same time, and has the last one", async () => {
  await world();
  await runs("Ada", 1);
  const { told, last } = open();
  await vi.waitFor(() => {
    expect(last()).toEqual([["Ada", 1]]);
  });
  const before = told.length;
  for (let k = 2; k <= 30; k++) await runs("Ada", k);
  await vi.waitFor(() => {
    expect(last()).toEqual([["Ada", 30]]);
  });
  expect(told.length - before).toBeLessThan(30);
});

it("has what changed while the line was away", async () => {
  await world();
  await runs("Ada", 40);
  const { connection, last } = open();
  await vi.waitFor(() => {
    expect(last()).toEqual([["Ada", 40]]);
  });
  connection.socket.io.engine.close();
  await runs("Ada", 41);
  // It rests for a moment before it tries again
  await vi.waitFor(
    () => {
      expect(last()).toEqual([["Ada", 41]]);
    },
    { timeout: 6_000 },
  );
});

it("hears nothing more once it has ended", async () => {
  await world();
  await runs("Ada", 40);
  const { told, watching, last } = open();
  const other = open();
  await vi.waitFor(() => {
    expect([last(), other.last()]).toEqual([[["Ada", 40]], [["Ada", 40]]]);
  });
  watching.end();
  const { length } = told;
  await runs("Ada", 41);
  await vi.waitFor(() => {
    expect(other.last()).toEqual([["Ada", 41]]);
  });
  expect(told).toHaveLength(length);
});

it("says why it has no answer, and asks again when somebody wants that", async () => {
  const connection = connect();
  const told: Answer<unknown>[] = [];
  const crooked = { method: "getHighScores", input: { worldId: 1 }, models: ["gameScore"] };
  const watching = watchQuery(connection, { service: "gameService", ...crooked }, (answer) => {
    told.push(answer);
  });
  connection.open();
  await vi.waitFor(() => {
    expect(told.at(-1)?.error).toMatchObject({ code: "VALIDATION" });
  });
  const { length } = told;
  watching.again();
  await vi.waitFor(() => {
    expect(told.length).toBeGreaterThan(length);
  });
  watching.end();
});
