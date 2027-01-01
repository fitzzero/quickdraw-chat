// Somebody changes who may do what on a board, and in the same moment the server stores the drawing.
// Both are in one row, and PostgreSQL lets only one of two such changes through. quickdraw's sharing
// kit then starts over. It needs a real PostgreSQL (TEST_DATABASE_URL, as in CI), since the database
// in memory has one connection only, on which nothing happens at the same time.
import type { PrismaClient } from "@project/db";
import { openTestDatabase, setTestPrisma } from "@project/db/testing";
import { Client } from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { boards } from "../../services/board/rooms.js";
import { createTestUser } from "../factories/user-factory.js";
import { startTestApp, user, type ApiTestApp } from "../utils/app.js";
import { BoardPage } from "../utils/board-page.js";
import { SilentLine } from "../utils/silent-line.js";

const { TEST_DATABASE_URL: database = "" } = process.env;
/** So often the kit tries. */
const TRIES = 3;

describe.skipIf(database === "")("a board that is stored while its list changes", () => {
  let line: SilentLine;
  let opened: ReturnType<typeof openTestDatabase>;
  let app: ApiTestApp;
  const pages: BoardPage[] = [];
  /** What happens once a change has read the list, and before it writes it. */
  let meanwhile: (() => Promise<void>) | undefined;
  let tries = 0;

  beforeAll(async () => {
    line = await SilentLine.open(database);
    opened = openTestDatabase({ url: line.url, limitMs: 20_000, max: 10, min: 0 });
    const client = opened.prisma.$extends({
      query: {
        board: {
          update: async ({ args, query }) => {
            if (args.data.acl !== undefined && meanwhile !== undefined) {
              tries += 1;
              await meanwhile();
            }
            return query(args);
          },
        },
      },
    });
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- an extension that only waits leaves every method as it is
    setTestPrisma(client as unknown as PrismaClient);
  });
  afterAll(async () => {
    await opened.close();
    line.close();
  });
  beforeEach(async () => {
    app = await startTestApp();
  });
  afterEach(async () => {
    meanwhile = undefined;
    tries = 0;
    for (const page of pages.splice(0)) page.close();
    await app.close();
    vi.restoreAllMocks();
  });

  async function open(id: string, userId: string, name: string): Promise<BoardPage> {
    const page = new BoardPage(app.url, id, name, { principal: user(userId) });
    pages.push(page);
    await vi.waitFor(() => {
      expect(page.isDone).toBe(true);
      expect(boards().at(id)?.hands()).toContainEqual(expect.objectContaining({ page: name }));
    });
    return page;
  }

  /** Ada's board, on which Ben may draw and is, and Cleo isn't. */
  async function shop() {
    const [ada, ben, cleo] = [
      await createTestUser({ name: "Ada" }),
      await createTestUser({ name: "Ben" }),
      await createTestUser({ name: "Cleo" }),
    ];
    const owner = app.as(user(ada.id)).boardService;
    const { id } = await owner.create({ title: "Shop" });
    await owner.share({ id, userId: ben.id, level: "Moderate" });
    const page = await open(id, ada.id, "ada's");
    const bens = await open(id, ben.id, "ben's");
    await vi.waitFor(() => {
      expect(bens.canDraw).toBe(true);
    });
    const board = boards().at(id);
    if (board === undefined) throw new Error("Nobody has opened this board");
    let drawn = 0;
    /** Ada draws, and the server stores that, by a connection of its own. */
    const drawAndStore = async (): Promise<void> => {
      drawn += 1;
      const name = `Page ${String(drawn)}`;
      page.draw([{ do: "add", box: { name, kind: "screen", wide: 390, high: 844 } }]);
      await vi.waitFor(() => {
        expect(page.isDone).toBe(true);
      });
      await board.store();
      expect(await drawing()).toContain(name);
    };
    const row = () => opened.prisma.board.findUniqueOrThrow({ where: { id } });
    const drawing = async (): Promise<string> => (await row()).drawing;
    const list = async (): Promise<unknown> => (await row()).acl;
    return { id, board, owner, bens, ben: ben.id, cleo: cleo.id, drawAndStore, drawing, list };
  }
  type Shop = Awaited<ReturnType<typeof shop>>;

  /** The server stores a drawing in each of the first tries. */
  function storesIn(count: number, { drawAndStore }: Shop): void {
    meanwhile = async () => {
      if (tries <= count) await drawAndStore();
    };
  }

  it.each([1, TRIES - 1])("is shared all the same after %i conflicts", async (count) => {
    const all = await shop();
    const { id, owner, ben, cleo, board } = all;
    const allow = vi.spyOn(board, "allow");
    storesIn(count, all);
    await owner.share({ id, userId: cleo, level: "Moderate" });
    expect(tries).toBe(count + 1);
    expect(await all.list()).toEqual([
      { userId: ben, level: "Moderate" },
      { userId: cleo, level: "Moderate" },
    ]);
    expect(await all.drawing()).toContain(`Page ${String(count)}`);
    // The open board hears it once, however many tries it took
    expect(allow.mock.calls).toEqual([[cleo, true]]);
  });

  it("changes somebody's level, and their page knows", async () => {
    const all = await shop();
    const { id, owner, ben, bens } = all;
    storesIn(1, all);
    await owner.setLevel({ id, userId: ben, level: "Read" });
    expect(tries).toBe(2);
    expect(await all.list()).toEqual([{ userId: ben, level: "Read" }]);
    expect(await all.drawing()).toContain("Page 1");
    await vi.waitFor(() => {
      expect(bens.canDraw).toBe(false);
    });
  });

  /** The ways in which Ben goes. */
  const goes = [
    ["is taken off", ({ id, ben, owner }: Shop) => owner.unshare({ id, userId: ben })],
    ["leaves", ({ id, ben }: Shop) => app.as(user(ben)).boardService.leave({ id })],
  ] as const;

  it.each(goes)("somebody %s, and their page and agents go once", async (_, go) => {
    const all = await shop();
    const sendAway = vi.spyOn(all.board.agents, "sendAway");
    storesIn(1, all);
    await go(all);
    expect(tries).toBe(2);
    expect(await all.list()).toEqual([]);
    expect(sendAway.mock.calls).toEqual([[all.ben]]);
    await vi.waitFor(() => {
      expect(all.bens.refused?.code).toBe("FORBIDDEN");
      expect(all.board.hands().map(({ page }) => page)).toEqual(["ada's"]);
    });
  });

  const changes = [
    ...goes,
    [
      "gets another level",
      ({ id, ben, owner }: Shop) => owner.setLevel({ id, userId: ben, level: "Read" }),
    ],
    ["comes", ({ id, cleo, owner }: Shop) => owner.share({ id, userId: cleo, level: "Moderate" })],
  ] as const;

  it.each(changes)("nothing has happened when every try fails: somebody %s", async (_, go) => {
    const all = await shop();
    const { board, bens, ben } = all;
    const allow = vi.spyOn(board, "allow");
    const sendAway = vi.spyOn(board.agents, "sendAway");
    storesIn(TRIES, all);
    await expect(go(all)).rejects.toMatchObject({ code: "CONFLICT" });
    expect(tries).toBe(TRIES);
    expect(await all.list()).toEqual([{ userId: ben, level: "Moderate" }]);
    expect(allow).not.toHaveBeenCalled();
    expect(sendAway).not.toHaveBeenCalled();
    // Ben is still there, and draws
    bens.draw([{ do: "add", into: "Page 1", box: { name: "Mine" } }]);
    await vi.waitFor(() => {
      expect(bens.isDone).toBe(true);
    });
    await board.store();
    expect(await all.drawing()).toContain("Mine");
    expect([bens.refused, bens.canDraw, bens.said]).toEqual([undefined, true, []]);
  });

  /**
   * PostgreSQL can also refuse a change at the very end, when the kit has long said what changes. It
   * does so here for the first ones, whatever else happens.
   */
  async function refusesAtCommit(count: number, does: () => Promise<void>): Promise<void> {
    const direct = new Client(database);
    await direct.connect();
    const run = (sql: string) => direct.query(sql);
    // A sequence counts on, also when what has asked it is undone
    await run(`
      CREATE SEQUENCE refusals;
      CREATE FUNCTION refuse() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
        IF nextval('refusals') <= ${String(count)} THEN
          RAISE EXCEPTION 'could not serialize access' USING ERRCODE = '40001';
        END IF;
        RETURN NULL;
      END $$;
      CREATE CONSTRAINT TRIGGER refuse AFTER UPDATE OF acl ON boards
        DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION refuse()`);
    try {
      await does();
      const { rows } = await direct.query<{ n: number }>(
        "SELECT last_value::int AS n FROM refusals",
      );
      expect(rows).toEqual([{ n: Math.min(count + 1, TRIES) }]);
    } finally {
      await run("DROP FUNCTION refuse CASCADE; DROP SEQUENCE refusals");
      await direct.end();
    }
  }

  it.each(changes)(
    "the open board hears once what is stored in the end: somebody %s",
    async (_, go) => {
      const all = await shop();
      const allow = vi.spyOn(all.board, "allow");
      await refusesAtCommit(TRIES - 1, async () => {
        await go(all);
      });
      expect(allow).toHaveBeenCalledOnce();
    },
  );

  it.each(changes)("it hears nothing when every commit fails: somebody %s", async (_, go) => {
    const all = await shop();
    const allow = vi.spyOn(all.board, "allow");
    const sendAway = vi.spyOn(all.board.agents, "sendAway");
    await refusesAtCommit(TRIES, async () => {
      await expect(go(all)).rejects.toMatchObject({ code: "CONFLICT" });
    });
    expect(await all.list()).toEqual([{ userId: all.ben, level: "Moderate" }]);
    expect(allow).not.toHaveBeenCalled();
    expect(sendAway).not.toHaveBeenCalled();
    expect(all.board.hands().map(({ page }) => page)).toContain("ben's");
    expect([all.bens.refused, all.bens.canDraw]).toEqual([undefined, true]);
  });

  /** The change is stored, but the line breaks before its answer comes. So nobody knows. */
  function losesTheAnswer(): void {
    meanwhile = () => {
      line.loseAnswerTo("COMMIT", "closed");
      return Promise.resolve();
    };
  }

  it("whoever is taken off goes also when the answer gets lost", async () => {
    const { id, ben, bens, board, owner, list } = await shop();
    const sendAway = vi.spyOn(board.agents, "sendAway");
    losesTheAnswer();
    await expect(owner.unshare({ id, userId: ben })).rejects.toMatchObject({ code: "TIMEOUT" });
    expect(await list()).toEqual([]);
    expect(sendAway.mock.calls).toEqual([[ben]]);
    await vi.waitFor(() => {
      expect(bens.refused?.code).toBe("FORBIDDEN");
    });
  });

  it("nobody gets a right on the open board when the answer gets lost", async () => {
    const { id, cleo, board, owner } = await shop();
    const allow = vi.spyOn(board, "allow");
    losesTheAnswer();
    const change = owner.share({ id, userId: cleo, level: "Moderate" });
    await expect(change).rejects.toMatchObject({ code: "TIMEOUT" });
    expect(allow).not.toHaveBeenCalled();
  });
});
