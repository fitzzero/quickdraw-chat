// What the page of a board says while the server has no room for more, against the real server. What becomes of
// the strokes then has its tests in the API (board-full.int.test.ts).
import { createQuickdrawConnection, whoIsHere } from "@fitzzero/quickdraw-core/client/core";
import { afterEach, expect, it, onTestFinished, vi } from "vitest";
import { user } from "../../../api/src/__tests__/utils/app";
import {
  boardOf,
  pageOf,
  people,
  SmallServer,
  weightOf,
} from "../../../api/src/__tests__/utils/small-server";
import { type Seen, openOne } from "./board";

const server = new SmallServer();
afterEach(() => server.end());

/** Opens the page of a board of somebody's. */
function open(userId: string, id: string) {
  const connection = createQuickdrawConnection({
    url: server.url,
    auth: { principal: user(userId) },
  });
  const all: Seen[] = [];
  const one = openOne(connection, id, {
    here: whoIsHere(connection),
    show: (seen) => {
      all.push(seen);
    },
  });
  one.wire.follow(() => undefined);
  connection.open();
  onTestFinished(() => {
    one.close();
    connection.close();
  });
  return { ...one, all };
}
type Page = ReturnType<typeof open>;
/** A page asks again after five seconds. */
const says = ({ all }: Page, what: Seen): Promise<void> =>
  vi.waitFor(() => {
    expect(all.at(-1)).toEqual(what);
  }, 9_000);
const THERE = { is: "there", title: "Shop", canDraw: true, canShare: true } as const;

it("says that there's no room for the board, and opens it by itself", async () => {
  await server.start(1);
  const [ada = "", ben = ""] = await people("Ada", "Ben");
  const adas = await server.own(ada);
  const page = open(ben, await boardOf(ben));
  await says(page, { is: "waiting" });
  adas.page.close();
  await says(page, THERE);
  const said = page.all.map(({ is }) => is);
  expect([...new Set(said)]).toEqual(["connecting", "waiting", "there"]);
});

it("says so beside the board when a stroke has to wait, and no more once it's drawn", async () => {
  await server.start(4);
  const [ada = "", ben = "", cleo = ""] = await people("Ada", "Ben", "Cleo");
  const others = [await server.own(ben), await server.own(cleo)] as const;
  const id = await boardOf(ada);
  const page = open(ada, id);
  await says(page, THERE);
  const { wire } = page;
  let n = 0;
  const draws = (name: string, many: number) =>
    wire.send({ id: name, page: wire.page, at: n, changes: [pageOf(name, many)] });
  // until more than a quarter of the memory is hers, and only another one is left
  while (weightOf(id) <= 1.01) n = (await draws(`Page ${String(n)}`, 75)).n ?? 0;
  expect(page.all.at(-1)).toEqual(THERE);
  const last = draws("Last", 1);
  await says(page, { ...THERE, isWaiting: true });
  expect(wire.hasUnsent).toBe(true);
  others[0].page.close();
  expect(await last).toMatchObject({ n: n + 1, wrong: [] });
  await says(page, THERE);
  expect(wire.hasUnsent).toBe(false);
});
