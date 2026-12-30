// Another look comes as a wave from where somebody has pressed.

import type { Locator, Page } from "playwright/test";
import type { LookName } from "../../web-experimental/src/looks/names.js";
import { gate, holdScripts, keeps } from "../first-steps.js";
import { addressOf, expect, test } from "../fixtures.js";
import { choiceOf, choose, filesOfLooks, hasArrived, isComing } from "../look-steps.js";
import { isDrawing, pictureOf } from "../pages-steps.js";

test.skip(({ app }) => app.name !== "quickdraw-ui", "only the quickdraw-ui app has looks");

type Point = readonly [x: number, y: number];
const middleOf = async (what: Locator): Promise<Point> => {
  const { x = 0, y = 0, width = 0, height = 0 } = (await what.boundingBox()) ?? {};
  return [x + width / 2, y + height / 2];
};

/**
 * What this look needs, and the page doesn't have yet, only comes when somebody says so. Not its letters: as long as
 * some are on their way, there's no picture of a page.
 */
async function holdLook(
  page: Page,
  look: LookName,
  worn: LookName,
): Promise<{ readonly letCome: () => void }> {
  const filesOf = await filesOfLooks(page);
  const others = filesOf(worn);
  const own = filesOf(look).filter((file) => file.endsWith(".js") && !others.includes(file));
  const { held, letGo } = gate();
  await page.route(
    ({ pathname }) => own.some((file) => pathname.endsWith(file)),
    async (route) => {
      await held;
      await route.fallback();
    },
  );
  return { letCome: letGo };
}
/** From here on, the page's time only goes on when the test says so. */
async function stopTime(page: Page): Promise<void> {
  // oxlint-disable-next-line project/by-role-and-name -- the page's own clock
  const now = await page.evaluate(() => Date.now());
  // A busy computer takes a while until it gets there, and there's no way back
  await page.clock.pauseAt(now + 10_000);
}
/** Only the first and the last picture on the way are drawn: a computer without a graphics card takes long for each. */
async function goOn(page: Page, by: number): Promise<void> {
  await page.clock.runFor(50);
  await page.clock.fastForward(by - 50);
  await page.clock.runFor(20);
}
const shot = async (page: Page): Promise<string> => (await page.screenshot()).toString("base64");

/** How much of the new look is there: 0 is the old one, and 1 the new one. */
interface Share {
  readonly near: number;
  readonly far: number;
}
/** Compares three pictures of what was pressed, and in the corner of the window that is furthest from it. */
const shareOf = (page: Page, pictures: readonly string[], press: Point): Promise<Share> =>
  // oxlint-disable-next-line project/by-role-and-name -- the browser reads the pictures
  page.evaluate(
    async ([shots, [x, y]]) => {
      const [before, middle, after] = await Promise.all(
        shots.map(async (picture) => {
          const bytes = Uint8Array.from(atob(picture), (letter) => letter.charCodeAt(0));
          const image = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
          const pen = new OffscreenCanvas(innerWidth, innerHeight).getContext("2d");
          pen?.drawImage(image, 0, 0, innerWidth, innerHeight);
          return pen?.getImageData(0, 0, innerWidth, innerHeight).data ?? [];
        }),
      );
      /** Only what differs between both looks says anything. */
      const around = (atX: number, atY: number, size: number): number => {
        let [way, all] = [0, 0];
        for (let row = Math.max(0, atY - size); row < Math.min(innerHeight, atY + size); row += 1) {
          for (let k = Math.max(0, atX - size); k < Math.min(innerWidth, atX + size); k += 1) {
            for (let color = 0; color < 3; color += 1) {
              const at = (row * innerWidth + k) * 4 + color;
              const [from = 0, now = 0, to = 0] = [before?.[at], middle?.[at], after?.[at]];
              way += (now - from) * Math.sign(to - from);
              all += Math.abs(to - from);
            }
          }
        }
        if (all === 0) throw new Error("both looks are the same there");
        return way / all;
      };
      const corner = [x < innerWidth / 2 ? innerWidth : 0, y < innerHeight / 2 ? innerHeight : 0];
      return {
        near: around(Math.round(x), Math.round(y), 12),
        far: around(corner[0] ?? 0, corner[1] ?? 0, 80),
      };
    },
    [pictures, press] as const,
  );

/** So long after it begins, most of what is close to the press has changed, and hardly anything in the furthest corner. */
const MIDDLE = 430;

interface Change {
  readonly from: LookName;
  readonly to: LookName;
  readonly path: string;
  /** Gets to what somebody presses. */
  readonly find: (page: Page) => Promise<Locator>;
  readonly press: (what: Locator) => Promise<unknown>;
  /** So much later one looks at it. */
  readonly after?: number;
}
/** Somebody takes another look, and this says how much of it is there a little later. */
async function changing(page: Page, change: Change): Promise<Share> {
  const { from, to, path, find, press, after = MIDDLE } = change;
  await page.clock.install();
  await keeps(page, { look: from });
  const { letCome } = await holdLook(page, to, from);
  await page.goto(addressOf(path));
  await isDrawing(page);
  const what = await find(page);
  const place = await middleOf(what);
  await press(what);
  await stopTime(page);
  const before = await shot(page);
  letCome();
  await isComing(page, to);
  await goOn(page, after);
  const middle = await shot(page);
  await goOn(page, 1_500);
  return shareOf(page, [before, middle, await shot(page)], place);
}
/** It comes from the press. */
function isWave({ near, far }: Share): void {
  expect(near, "the new look near the press").toBeGreaterThan(0.5);
  expect(far, "the new look far from it").toBeLessThan(0.2);
}
const BOOK: Pick<Change, "from" | "to" | "find"> = {
  from: "quickdraw",
  to: "book",
  find: (page) => choiceOf(page, "book"),
};

test("it has reached what is near the press, and not what is far from it", async ({
  demo,
  open,
}) => {
  const press = (what: Locator) => what.click();
  isWave(await changing(await open("user", "/nowhere"), { ...BOOK, path: "/", press }));
  const path = `/chats/${demo.chatId}`;
  isWave(await changing(await open("user", "/nowhere"), { ...BOOK, path, press }));
});

test("with the keyboard, it comes from the button", async ({ open }) => {
  const press = (what: Locator) => what.press("Enter");
  isWave(await changing(await open("user", "/nowhere"), { ...BOOK, path: "/", press }));
});

test("whoever wants less motion has the new look at once", async ({ open }) => {
  const page = await open("user", "/nowhere");
  await page.emulateMedia({ reducedMotion: "reduce" });
  const press = (what: Locator) => what.click();
  const { near, far } = await changing(page, { ...BOOK, path: "/", press, after: 60 });
  expect(near).toBeGreaterThan(0.99);
  expect(far).toBeGreaterThan(0.99);
});

test("the switch for the night changes all of the page at the same time", async ({ open }) => {
  const { near, far } = await changing(await open("user", "/nowhere"), {
    ...{ from: "day", to: "quickdraw", path: "/account", after: 150 },
    find: (page) => Promise.resolve(page.getByRole("switch", { name: "Dark Mode" })),
    press: (what) => what.click(),
  });
  expect(far).toBeGreaterThan(0.2);
  expect(Math.abs(near - far)).toBeLessThan(0.25);
});

test("a look that somebody pressed before the script was there comes from its button", async ({
  open,
}) => {
  const page = await open("user", "/nowhere");
  await page.clock.install();
  await keeps(page, { look: "quickdraw" });
  const { letGo } = await holdScripts(page);
  const { letCome } = await holdLook(page, "book", "quickdraw");
  await page.goto(addressOf("/"), { waitUntil: "commit" });
  const book = page.getByRole("button", { name: "Book", exact: true });
  await book.click();
  const place = await middleOf(book);
  // By the time the page does that press again, something at the other end has the focus
  await page.getByRole("button", { name: "Standard app" }).focus();
  await letGo();
  await stopTime(page);
  const before = await shot(page);
  letCome();
  await isComing(page, "book");
  await goOn(page, MIDDLE);
  const middle = await shot(page);
  await goOn(page, 1_500);
  isWave(await shareOf(page, [before, middle, await shot(page)], place));
});

test("whoever takes three looks quickly ends with the last one", async ({ open }) => {
  const page = await open("user", "/nowhere");
  for (const look of ["office", "quickdraw", "book"] as const) await choose(page, look);
  await hasArrived(page, "book");
  // The menu stays open, and can lie over the title
  await page.keyboard.press("Escape");
  const title = page.getByRole("heading", { name: "Not Found" });
  const picture = await pictureOf(title);
  await page.reload();
  await isDrawing(page);
  expect((await pictureOf(title)) === picture, "it looks as after loading it again").toBe(true);
});
