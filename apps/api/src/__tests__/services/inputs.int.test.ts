// What each person has chosen on the page with every input: who gets a row and who sees it, and that whoever
// fills in something wrong reads why, at that very field.

import { QuickdrawError } from "@fitzzero/quickdraw-core";
import { describeAccessMatrix, expectBudget } from "@fitzzero/quickdraw-core/testing";
import { resetDatabase, seedTestUsers, testPrisma } from "@project/db/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { inputsService } from "../../services/inputs/index.js";
import { createTestUser } from "../factories/user-factory.js";
import { agent, startTestApp, subscribeEntity, user, type ApiTestApp } from "../utils/app.js";

let app: ApiTestApp;
let ada: string;

beforeAll(async () => {
  app = await startTestApp();
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await resetDatabase();
  const { regular } = await seedTestUsers();
  ada = regular.id;
  app.frames.clear();
});

const mine = (userId = ada) => app.as(user(userId)).inputsService;

describe("InputsService", () => {
  it("makes a person's row the first time, and only reads it after that", async () => {
    const made = await mine().open({});
    expect(made).toMatchObject({ id: ada, name: "Ada Moss", seats: 2, size: null, extras: [] });
    await mine().update({ id: ada, name: "Ada L" });
    expect(await mine().open({})).toMatchObject({ id: ada, name: "Ada L" });
    expect(await testPrisma.inputs.count()).toBe(1);
  });

  it("makes one row when two windows open the page at the same time", async () => {
    const opened = await Promise.all(Array.from({ length: 8 }, () => mine().open({})));
    expect(new Set(opened.map(({ id }) => id))).toEqual(new Set([ada]));
    expect(await testPrisma.inputs.count()).toBe(1);
  });

  it("sends a change to every page that is open, also an agent's, and opening it changes nothing", async () => {
    await mine().open({});
    const page = await app.connect(user(ada));
    await subscribeEntity(page, "inputsService", ada);
    app.frames.clear();
    await mine().open({});

    const own = app.as(agent(ada)).inputsService;
    for (const change of [{ isPacked: true }, { startDate: "2027-03-12", endDate: "2027-03-14" }]) {
      await own.update({ id: ada, ...change });
      const { data } = await app.frames.waitFor({ event: "qd:e", userId: ada });
      expect(data).toMatchObject({ s: "inputsService", id: ada, d: change });
      app.frames.clear();
    }
    page.close();
  });

  it.each([
    ["name", "", "What are you called?"],
    ["name", "Nobody", "That can't be: somebody is there"],
    ["name", "x".repeat(51), "Fifty letters at most"],
    ["description", "x".repeat(501), "Five hundred letters at most"],
    ["email", "ada", "That's no e-mail address"],
    ["seats", 0, "One at least"],
    ["seats", 10, "Nine at most"],
    ["seats", 2.5, "Whole seats only"],
    ["startDate", "12.3.2027", "Write it as 2027-03-12"],
    ["endDate", "2027-02-30", "Write it as 2027-03-12"],
    ["time", "half past six", "Write it as 18:30"],
    ["color", "blue", "Write it as #2155c4"],
  ])("says at %s what is wrong with %j", async (field, value, words) => {
    await mine().open({});
    const refused = await mine()
      .update({ id: ada, [field]: value })
      .then(
        () => undefined,
        (error: unknown) => error,
      );
    expect(refused).toBeInstanceOf(QuickdrawError);
    expect(refused).toMatchObject({
      code: "VALIDATION",
      data: { issues: [{ path: [field], message: words }] },
    });
  });

  it("lets one empty what isn't needed", async () => {
    await mine().open({});
    await mine().update({ id: ada, email: "ada@example.com", size: "m", startDate: "2027-03-12" });
    const nothing = { email: null, size: null, startDate: null, description: "" };
    expect(await mine().update({ id: ada, ...nothing })).toMatchObject(nothing);
  });

  it("reads little on the way", async () => {
    await expectBudget(() => mine().open({}), { name: "open the page for the first time" });
    await expectBudget(() => mine().open({}), { name: "open it again" });
    await expectBudget(() => mine().update({ id: ada, seats: 3 }), { name: "change one input" });
  });
});

describe("InputsService access", () => {
  it("is the person's own, and that of an agent who acts for them", async () => {
    const [ben, keeper, helper] = [
      await createTestUser(),
      await createTestUser({ serviceAccess: { inputsService: "Admin" } }),
      await createTestUser({ serviceAccess: { inputsService: "Moderate" } }),
    ];
    await mine().open({});
    await describeAccessMatrix(app, {
      service: inputsService,
      principals: {
        owner: user(ada),
        agent: agent(ada),
        stranger: user(ben.id),
        // Whoever looks after the service. A smaller right to it says nothing about anybody's row
        keeper: user(keeper.id),
        helper: user(helper.id),
      },
      cases: [
        // Everybody opens their own
        { method: "open", input: {}, allow: ["owner", "agent", "stranger", "keeper", "helper"] },
        {
          method: "update",
          input: { id: ada, seats: 4 },
          allow: ["owner", "agent", "keeper"],
        },
      ],
    });
    expect(await testPrisma.inputs.count()).toBe(4);
  });

  it("shows nobody another one's row, nor that there is none yet", async () => {
    const ben = await createTestUser();
    await mine().open({});
    const [owner, stranger, nobody] = [
      await app.connect(user(ada)),
      await app.connect(user(ben.id)),
      await app.connect(null),
    ];
    const no = { ok: true, r: [{ ok: false, e: { code: "FORBIDDEN" } }] };
    const read = (one: typeof owner, id: string) => subscribeEntity(one, "inputsService", id);
    expect(await read(owner, ada)).toMatchObject({ ok: true, r: [{ ok: true, d: { id: ada } }] });
    expect(await read(stranger, ada)).toMatchObject(no);
    expect(await read(nobody, ada)).toMatchObject({ ok: false, e: { code: "UNAUTHENTICATED" } });
    // That's why the page opens it first
    expect(await read(stranger, ben.id)).toMatchObject(no);
    for (const one of [owner, stranger, nobody]) one.close();
  });
});
