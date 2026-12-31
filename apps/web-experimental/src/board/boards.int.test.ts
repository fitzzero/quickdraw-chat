// What the list of somebody's boards says, against the real server.
import { createQuickdrawConnection } from "@fitzzero/quickdraw-core/client/core";
import { testPrisma } from "@project/db/testing";
import { afterAll, beforeAll, expect, it, onTestFinished, vi } from "vitest";
import { createTestUser } from "../../../api/src/__tests__/factories/user-factory";
import { type ApiTestApp, startTestApp, user } from "../../../api/src/__tests__/utils/app";
import { Boards, type Seen } from "./boards";
import { ago } from "./words";

let app: ApiTestApp;
beforeAll(async () => {
  app = await startTestApp();
});
afterAll(async () => {
  await app.close();
});

const [MINUTE, DAY] = [60_000, 24 * 60 * 60_000];

/** Opens somebody's list, or nobody's. `last` is what it says right now. */
function open(userId: string | null) {
  const connection = createQuickdrawConnection({
    url: app.url,
    auth: userId === null ? undefined : { principal: user(userId) },
  });
  const boards = new Boards(connection);
  const all: Seen[] = [];
  const stop = boards.follow((seen) => {
    all.push(seen);
  });
  connection.open();
  onTestFinished(() => {
    stop();
    connection.close();
  });
  const signIn = (other: string): void => {
    connection.setAuth({ principal: user(other) });
  };
  const last = (): unknown => {
    const seen = all.at(-1);
    if (seen?.is !== "there") return seen?.is;
    return seen.rows.map(({ title, about }) => [title, about.replaceAll("\u00A0", " ")]);
  };
  return { boards, all, last, signIn };
}
/** Waits until the list says this. */
const says = (list: ReturnType<typeof open>, what: unknown) =>
  vi.waitFor(() => {
    expect(list.last()).toEqual(what);
  });

async function people(...names: readonly string[]): Promise<string[]> {
  const made: string[] = [];
  for (const name of names) made.push((await createTestUser({ name })).id);
  return made;
}
/** A board that was drawn on last so long ago. */
async function board(title: string, ownerId = "", others: readonly string[] = [], age = 0) {
  const acl = others.map((userId) => ({ userId, level: "Read" }));
  const updatedAt = new Date(Date.now() - age);
  const { id } = await testPrisma.board.create({ data: { title, ownerId, acl, updatedAt } });
  return id;
}

const isReply = (value: unknown): value is (answer: unknown) => void => typeof value === "function";

it("says that nobody is signed in", async () => {
  await says(open(null), "signed out");
});

it("lists the boards that somebody may see, with who else is on them and since when", async () => {
  const [ada, ben, cleo, dan, eve, finn] = await people("Ada", "Ben", "Cleo", "Dan", "Eve", "Finn");
  const others = [ben, cleo, dan, eve, finn].map(String);
  await board("Everybody's", ada, others, 5 * MINUTE);
  await board("Ada's own", ada);
  await board("Ben's own", ben, [cleo ?? ""]);
  await board("From Ben", ben, [ada ?? ""], 90 * MINUTE);
  await board("From Cleo", cleo, [ben ?? "", ada ?? ""], DAY);
  await board("Three", ada, others.slice(0, 3), 2 * DAY);
  await board("Long ago", ada, [], Date.now() - Date.UTC(2020, 1, 3, 12));
  const list = open(ada ?? null);
  await says(list, [
    ["Ada's own", "Just now"],
    ["Everybody's", "With Ben, Cleo and 3 more · 5 minutes ago"],
    ["From Ben", "Ben's · 1 hour ago"],
    ["From Cleo", "Cleo's, with Ben · 1 day ago"],
    ["Three", "With Ben, Cleo and Dan · 2 days ago"],
    ["Long ago", "Feb 3, 2020"],
  ]);
  // every name was there the first time that the list was
  const lists = list.all.filter(({ is }) => is === "there");
  expect(lists[0]).toEqual(lists.at(-1));
});

it("says a date once something is long ago, and the year only when it's another one", () => {
  // no line ends in the middle of it
  expect(ago(Date.UTC(2026, 10, 16, 12), Date.UTC(2026, 11, 26, 12))).toBe("Nov\u00A016");
  expect(ago(Date.UTC(2025, 11, 1, 12), Date.UTC(2026, 0, 20, 12))).toBe("Dec\u00A01,\u00A02025");
  expect(ago(0, 4 * MINUTE)).toBe("4\u00A0minutes\u00A0ago");
});

it("follows what others do with a board, and keeps the rows in which nothing changes", async () => {
  const [ada = "", ben = "", cleo = ""] = await people("Ada", "Ben", "Cleo");
  const [shop] = [await board("Shop", ben, [], MINUTE), await board("Mine", ada, [], 2 * MINUTE)];
  const list = open(ada);
  const mine = ["Mine", "2 minutes ago"];
  await says(list, [mine]);
  const rowOf = (title: string) => {
    const seen = list.all.at(-1);
    return seen?.is === "there" ? seen.rows.find((row) => row.title === title) : undefined;
  };
  const before = rowOf("Mine");

  // Ben lets her in, renames it, lets Cleo in as well, and takes it back
  const by = app.as(user(ben)).boardService;
  await by.share({ id: shop, userId: ada, level: "Read" });
  await says(list, [["Shop", "Ben's · Just now"], mine]);
  await by.update({ id: shop, title: "Corner shop" });
  await says(list, [["Corner shop", "Ben's · Just now"], mine]);
  await by.share({ id: shop, userId: cleo, level: "Moderate" });
  await says(list, [["Corner shop", "Ben's, with Cleo · Just now"], mine]);
  await by.unshare({ id: shop, userId: ada });
  await says(list, [mine]);
  // and once more, until it's gone for good
  await by.share({ id: shop, userId: ada, level: "Moderate" });
  await says(list, [["Corner shop", "Ben's, with Cleo · Just now"], mine]);
  await by.delete({ id: shop });
  await says(list, [mine]);
  expect(rowOf("Mine")).toBe(before);
});

it("makes a board, and finds one that was made elsewhere when somebody comes back", async () => {
  const [ada = ""] = await people("Ada");
  const list = open(ada);
  await says(list, []);
  const id = await list.boards.create("Plants");
  expect(await testPrisma.board.findUnique({ where: { id } })).toMatchObject({ ownerId: ada });
  await app.as(user(ada)).boardService.create({ title: "Shop" });
  list.boards.refresh();
  await says(list, [
    ["Shop", "Just now"],
    ["Plants", "Just now"],
  ]);
});

it("shows nothing of somebody else's once another person is signed in", async () => {
  const [ada = "", ben = ""] = await people("Ada", "Ben");
  await board("Ada's own", ada, [], 1_000);
  await board("Ben's own", ben, [ada]);
  const list = open(ada);
  await says(list, [
    ["Ben's own", "Ben's · Just now"],
    ["Ada's own", "Just now"],
  ]);
  const reload = vi.fn<() => void>();
  vi.stubGlobal("location", { reload });
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
  const before = list.all.length;
  list.signIn(ben);
  // The page loads anew for Ben, and until then nothing stands there
  await vi.waitFor(() => {
    expect(reload).toHaveBeenCalledOnce();
  });
  await says(list, "connecting");
  expect(list.all.slice(before).filter(({ is }) => is === "there")).toEqual([]);
});

it("shows older boards when somebody wants more", async () => {
  const [ada = ""] = await people("Ada");
  const data = Array.from({ length: 130 }, (_, k) => {
    const updatedAt = new Date(Date.now() - k * MINUTE);
    return { title: `Board ${String(k)}`, ownerId: ada, acl: [], updatedAt };
  });
  await testPrisma.board.createMany({ data });
  const { boards, all } = open(ada);
  const shows = (rows: number, hasMore: boolean) =>
    vi.waitFor(() => {
      const seen = all.at(-1);
      const now = seen?.is === "there" ? [seen.rows.length, seen.hasMore] : seen?.is;
      expect(now).toEqual([rows, hasMore]);
    });
  await shows(50, true);
  boards.more();
  await shows(100, true);
  boards.more();
  await shows(130, false);
});

it("says when the boards didn't load, and shows them once they do", async () => {
  const [ada = ""] = await people("Ada");
  await board("Mine", ada);
  // the server can't answer, as when its database is away
  let isAway = true;
  app.server.io.on("connection", (socket) => {
    socket.use(([event, , reply], next) => {
      if (event !== "qd:call" || !isAway || !isReply(reply)) next();
      else reply({ ok: false, e: { code: "INTERNAL", message: "The database is away" } });
    });
  });
  const list = open(ada);
  await says(list, "failed");
  isAway = false;
  list.boards.refresh();
  await says(list, [["Mine", "Just now"]]);
});

it("lets go of a board, on every list at once, when it's deleted or somebody leaves it", async () => {
  const [ada = "", ben = "", cleo = ""] = await people("Ada", "Ben", "Cleo");
  const shop = await board("Shop", ada, [ben, cleo], DAY);
  const plants = await board("Plants", ben, [ada], 2 * DAY);
  const [here, elsewhere, bens] = [open(ada), open(ada), open(ben)];
  await says(here, [
    ["Shop", "With Ben and Cleo · 1 day ago"],
    ["Plants", "Ben's · 2 days ago"],
  ]);
  const seen = here.all.at(-1);
  expect(seen?.is === "there" && seen.rows.map(({ owner, others }) => [owner, others])).toEqual([
    [undefined, ["Ben", "Cleo"]],
    ["Ben", []],
  ]);
  await says(bens, [
    ["Shop", "Ada's, with Cleo · 1 day ago"],
    ["Plants", "With Ada · 2 days ago"],
  ]);

  await expect(here.boards.delete(plants)).rejects.toMatchObject({ code: "FORBIDDEN" });
  await expect(here.boards.goFrom(shop)).rejects.toThrow("It's yours");
  await here.boards.delete(shop);
  for (const list of [here, elsewhere]) await says(list, [["Plants", "Ben's · 2 days ago"]]);
  await elsewhere.boards.goFrom(plants);
  for (const list of [here, elsewhere]) await says(list, []);
  await says(bens, [["Plants", expect.not.stringContaining("Ada")]]);
});
