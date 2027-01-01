// The game of the whole app, as index.ts starts it (services/game/start.ts): what is done
// once the app is built, which sim hears of an edit, and that nothing stays behind.
import { afterEach, describe, expect, it, vi } from "vitest";
import { testDatabase, testPrisma } from "@project/db/testing";
import { DEFAULT_TUNABLES, PARTY_WORLD_KIND } from "@project/shared";
import { notifyChanged, onChanged } from "../../services/definition/index.js";
import { activeGameRuntime, createGameRuntime } from "../../services/game/runtime.js";
import { createTestUser } from "../factories/user-factory.js";
import { user } from "../utils/app.js";
import { serveApp, type ServedApp } from "../utils/auth.js";

const TWO_DAYS = 48 * 60 * 60 * 1_000;

let served: ServedApp | undefined;

async function closeServed(): Promise<void> {
  const app = served;
  served = undefined;
  await app?.close();
}

afterEach(closeServed);

describe("startGame", () => {
  it("applies an admin's edit to the sim built last, and to none once the server closed", async () => {
    served = await serveApp();
    const started = activeGameRuntime();
    started?.loop.stop();
    // In the place of the app's own, as the browser tests do
    const { sim } = createGameRuntime(testDatabase.db, { tunables: { npcCount: 0 } });
    expect(sim).not.toBe(started?.sim);

    const editor = await createTestUser({ serviceAccess: { definitionService: "Admin" } });
    await served.as(user(editor.id)).definitionService.adminCreate({
      data: {
        type: "tunables",
        key: "snake",
        data: { baseSpeed: 275 },
        version: 1,
        enabled: true,
      },
    });
    await vi.waitFor(() => {
      expect(sim.tunables.baseSpeed).toBe(275);
    });
    expect(started?.sim.tunables.baseSpeed).toBe(DEFAULT_TUNABLES.baseSpeed);

    await closeServed();
    notifyChanged({ type: "tunables", key: "snake", data: { baseSpeed: 300 } });
    expect(sim.tunables.baseSpeed).toBe(275);
  });

  it("has deleted the parties that ended long ago once the app is built", async () => {
    await testPrisma.gameWorld.create({
      data: {
        slug: "old-party",
        name: "Old party",
        kind: PARTY_WORLD_KIND,
        closedAt: new Date(Date.now() - TWO_DAYS),
      },
    });

    served = await serveApp();

    expect(await testPrisma.gameWorld.count({ where: { kind: PARTY_WORLD_KIND } })).toBe(0);
  });
});

describe("onChanged", () => {
  it("returns what ends the subscription, also while the listeners are told", () => {
    const heard: string[] = [];
    const offFirst = onChanged(() => {
      heard.push("first");
      offFirst();
    });
    const offSecond = onChanged(() => {
      heard.push("second");
    });
    const edit = { type: "items", key: "apple", data: {} };

    notifyChanged(edit);
    expect(heard).toEqual(["first", "second"]);

    // Ended already: a second call takes nobody else's place
    offFirst();
    notifyChanged(edit);
    expect(heard).toEqual(["first", "second", "second"]);

    offSecond();
    notifyChanged(edit);
    expect(heard).toHaveLength(3);
  });
});
