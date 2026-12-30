// The tree on the home page of the quickdraw-ui app. An app with a sign of its own doesn't need this file.

import type { Locator, Page } from "playwright/test";
import { EACH_LOOK } from "../../web-experimental/src/looks/names.js";
import { LEAVES } from "../../web-experimental/src/tree/leaves.js";
import { withoutCard } from "../contrast.js";
import { gate, holdScripts, keeps } from "../first-steps.js";
import { addressOf, expect, test } from "../fixtures.js";
import { GLASS } from "../look-steps.js";
import { goOnBy, isDrawing, isTaken, openSilent, pictureOf, stopTime } from "../pages-steps.js";

test.skip(({ app }) => app.name !== "quickdraw-ui", "only the quickdraw-ui app has it");

/** The box that it stands in. The app's name is right below it, so nobody hears of the tree. */
const treeOn = (page: Page): Locator =>
  // oxlint-disable-next-line project/by-role-and-name -- it's only there for the eye
  page.locator('main [data-picture="there"]:not(:has(img))').filter({ visible: true });
const shotOf = async (what: Locator): Promise<string> =>
  (await what.screenshot()).toString("base64");

/** Only the code of the real tree has these numbers. It comes once the test says so, and `isAsked` whether a page wants it. */
async function holdLeaves(
  page: Page,
): Promise<{ readonly isAsked: () => boolean; readonly letCome: () => void }> {
  const some = (LEAVES[0] ?? []).slice(0, 12).join(",");
  const { held, letGo } = gate();
  let isAsked = false;
  await page.route(/\/_ui\/chunks\//u, async (route) => {
    const response = await route.fetch();
    if ((await response.text()).includes(some)) {
      isAsked = true;
      await held;
    }
    await route.fulfill({ response });
  });
  return { isAsked: () => isAsked, letCome: letGo };
}

/** So many pixels of two pictures aren't the same. */
const differ = (page: Page, one: string, other: string): Promise<number> =>
  // oxlint-disable-next-line project/by-role-and-name -- the browser reads the pictures
  page.evaluate(
    async (pictures) => {
      const [first, second] = await Promise.all(
        pictures.map(async (picture) => {
          const bytes = Uint8Array.from(atob(picture), (letter) => letter.charCodeAt(0));
          const image = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
          const pen = new OffscreenCanvas(image.width, image.height).getContext("2d");
          pen?.drawImage(image, 0, 0);
          return pen?.getImageData(0, 0, image.width, image.height).data ?? [];
        }),
      );
      let count = 0;
      for (let k = 0; k < (first?.length ?? 0); k += 4) {
        const far = [0, 1, 2].map((n) => Math.abs((first?.[k + n] ?? 0) - (second?.[k + n] ?? 0)));
        if (Math.max(...far) > 48) count += 1;
      }
      return count;
    },
    [one, other],
  );

test("a plain one is there before its script, and nobody sees who draws it", async ({
  context,
  look: own,
}) => {
  test.slow();
  for (const look of EACH_LOOK.filter((one) => GLASS.has(one) === GLASS.has(own))) {
    const page = await context.newPage();
    await keeps(page, { look });
    const { isAsked } = await holdLeaves(page);
    const { letGo } = await holdScripts(page);
    await openSilent(page, "/");
    const tree = treeOn(page);
    await expect(tree).toBeVisible();
    const picture = `${look}.png`;
    await tree.screenshot({ path: test.info().snapshotPath(picture) });
    await letGo();
    await expect.poll(isAsked).toBe(true);
    // The build has written it with whole numbers, and an edge can lie a quarter of a pixel beside its place
    await expect.soft(tree).toHaveScreenshot(picture, { maxDiffPixels: 900 });
    await page.close();
  }
});

test("without a graphics card, the plain one stays, and nobody asks for the real one", async ({
  open,
}) => {
  const page = await open(null, "/nowhere");
  await withoutCard(page);
  const { isAsked } = await holdLeaves(page);
  await page.goto(addressOf("/"));
  await isTaken(page);
  await expect(treeOn(page)).toBeVisible();
  // A page that somebody uses has had all the time for it
  await page.getByRole("button", { name: /^Typed realtime/u }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(isAsked()).toBe(false);
});

test("the real one comes once the engine draws, and only on the home page", async ({
  demo,
  look,
  open,
}) => {
  const page = await open("user", "/nowhere");
  await page.emulateMedia({ reducedMotion: "reduce" });
  // In the bones, both are the same thin lines
  if (!GLASS.has(look)) await keeps(page, { look: "book" });
  const { isAsked, letCome } = await holdLeaves(page);
  for (const path of ["/chats", `/chats/${demo.chatId}`]) {
    await page.goto(addressOf(path));
    await isDrawing(page);
    expect(isAsked(), path).toBe(false);
  }
  await page.goto(addressOf("/"));
  await isDrawing(page);
  await expect.poll(isAsked).toBe(true);
  const plain = await pictureOf(treeOn(page));
  letCome();
  await expect.poll(() => shotOf(treeOn(page))).not.toBe(plain);
  // Whoever wants less motion has it standing still, also when their mouse goes elsewhere
  const real = await pictureOf(treeOn(page));
  await page.mouse.move(8, 300);
  await page.mouse.move(8, 500);
  expect((await pictureOf(treeOn(page))) === real, "it stands still").toBe(true);
});

test.describe("while its clock runs", () => {
  /** The home page with the real tree, whose time only goes on by the test's own steps. */
  async function openLiving(page: Page): Promise<Locator> {
    await page.clock.install();
    await keeps(page, { look: "office" });
    const { isAsked, letCome } = await holdLeaves(page);
    letCome();
    await page.goto(addressOf("/"));
    await isDrawing(page);
    await expect.poll(isAsked).toBe(true);
    await stopTime(page);
    return treeOn(page);
  }

  test("it leans to the mouse", async ({ isMobile, look, open }) => {
    test.skip(isMobile, "a phone has none");
    // One of its looks says enough, and in this one only what moves is another pixel
    test.skip(GLASS.has(look), "the other project has it");
    const page = await open(null, "/nowhere");
    const tree = await openLiving(page);
    const shots: string[] = [];
    for (const x of [8, 1270, 1270]) {
      await page.mouse.move(x, 400);
      await goOnBy(page, 30);
      shots.push(await shotOf(tree));
    }
    const [left = "", right = "", still = ""] = shots;
    // It sways by itself, too, but not that far
    const [leans, sways] = [await differ(page, left, right), await differ(page, right, still)];
    expect(sways).toBeGreaterThan(0);
    expect(leans).toBeGreaterThan(2 * sways);
  });

  test("it rests while nobody sees it", async ({ look, open }) => {
    test.skip(GLASS.has(look), "the other project has it");
    const page = await open(null, "/nowhere");
    await page.addInitScript(() => {
      const { prototype } = WebGL2RenderingContext;
      let pictures = 0;
      // oxlint-disable-next-line typescript/unbound-method -- the proxy hands on whose method it is
      prototype.clear = new Proxy(prototype.clear, {
        apply: (own, card, asked: [number]) => {
          pictures += 1;
          Object.assign(globalThis, { pictures });
          Reflect.apply(own, card, asked);
        },
      });
    });
    const tree = await openLiving(page);
    const picturesIn = async (steps: number): Promise<number> => {
      // oxlint-disable-next-line project/by-role-and-name -- how often the engine has drawn
      const count = () => page.evaluate(() => Number(Reflect.get(globalThis, "pictures")));
      const before = await count();
      await goOnBy(page, steps);
      return (await count()) - before;
    };
    expect(await picturesIn(10)).toBeGreaterThanOrEqual(8);
    await page.mouse.move(150, 300);
    await page.mouse.wheel(0, 1_500);
    // The page gets there by itself, and then nothing moves any more
    await expect.poll(() => picturesIn(10)).toBe(0);
    await expect(tree).not.toBeInViewport();
    await page.mouse.wheel(0, -1_500);
    await expect.poll(() => picturesIn(10)).toBeGreaterThanOrEqual(8);
    await expect(tree).toBeInViewport();
  });
});
