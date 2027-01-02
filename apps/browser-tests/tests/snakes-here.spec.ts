// The game's snakes on the home page of the quickdraw-ui app. An app without the game doesn't have this file.

import type { Locator, Page } from "playwright/test";
import type { LookName } from "../../web-experimental/src/looks/names.js";
import { HEAD_TAPER } from "../../web-experimental/src/snakes/taper.js";
import { withoutCard } from "../contrast.js";
import { gate, holdScripts, keeps } from "../first-steps.js";
import { addressOf, expect, test } from "../fixtures.js";
import { goOnBy, isDrawing, isTaken, openSilent, stopTime } from "../pages-steps.js";
import { main, topOf } from "../steps.js";

test.skip(({ app }) => app.name !== "quickdraw-ui", "only the quickdraw-ui app has them");

/** The full-screen picture over the cards that lets every press, tap and wheel through. */
const aboveOn = (page: Page): Locator =>
  // oxlint-disable-next-line project/by-role-and-name -- it's only there for the eye, and lets hands through
  page.locator('#page [data-picture="there"][data-through]');

/** The tree at the top of the home page, so a test can scroll past it and watch the snakes alone. */
const treeOn = (page: Page): Locator =>
  // oxlint-disable-next-line project/by-role-and-name -- it's only there for the eye
  page.locator('main [data-picture="there"]:not(:has(img))').filter({ visible: true });

const shotOf = async (page: Page): Promise<string> => (await page.screenshot()).toString("base64");
const cardShotOf = async (card: Locator): Promise<string> =>
  (
    await card.screenshot({
      animations: "disabled",
    })
  ).toString("base64");

interface HeldSnakes {
  readonly asked: () => number;
  readonly letCome: () => void;
}

/** Only the lazy snake runtime brings these head-to-neck numbers. */
async function holdSnakes(page: Page, areLost = false): Promise<HeldSnakes> {
  const some = HEAD_TAPER.join(",");
  const { held, letGo } = gate();
  let asked = 0;
  await page.route(/\/_ui\/chunks\//u, async (route) => {
    const response = await route.fetch();
    if ((await response.text()).includes(some)) {
      asked += 1;
      if (areLost) return route.fulfill({ status: 404 });
      await held;
    }
    return route.fulfill({ response });
  });
  return { asked: () => asked, letCome: letGo };
}

/** Counts the pictures that the engine draws. */
async function countPictures(page: Page): Promise<void> {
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
}

/** How many WebGL pictures come while time advances by `steps` frames. */
async function picturesIn(page: Page, steps: number, each = 50): Promise<number> {
  // oxlint-disable-next-line project/by-role-and-name -- how often the engine has drawn
  const count = () => page.evaluate(() => Number(Reflect.get(globalThis, "pictures") ?? 0));
  const before = await count();
  await goOnBy(page, steps, each);
  return (await count()) - before;
}

/** How many pixels differ markedly between two base64 PNG screenshots. */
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
        if (Math.max(...far) > 36) count += 1;
      }
      return count;
    },
    [one, other],
  );

test("none are asked for before the script, without a graphics card, or on other pages", async ({
  open,
  seeded,
}) => {
  const preScript = await open(null);
  const heldPre = await holdSnakes(preScript);
  await holdScripts(preScript);
  await openSilent(preScript, "/");
  await expect(
    preScript.getByRole("heading", { name: "Everything wired, nothing hidden" }),
  ).toBeVisible();
  expect(heldPre.asked()).toBe(0);
  await expect(aboveOn(preScript)).toHaveCount(0);
  await preScript.close();

  const noCard = await open(null);
  await withoutCard(noCard);
  const heldNoCard = await holdSnakes(noCard);
  await noCard.goto(addressOf("/"));
  await isTaken(noCard);
  await main(noCard)
    .getByRole("button", { name: /^Typed realtime/u })
    .click();
  await expect(noCard.getByRole("dialog")).toBeVisible();
  expect(heldNoCard.asked()).toBe(0);
  await expect(aboveOn(noCard)).toHaveCount(0);

  const elsewhere = await open("user");
  const heldElsewhere = await holdSnakes(elsewhere);
  for (const path of ["/chats", `/chats/${seeded.chatId}`]) {
    await elsewhere.goto(addressOf(path));
    await isDrawing(elsewhere);
    expect(heldElsewhere.asked(), path).toBe(0);
  }
});

test("when their code never comes, nobody asks again and again, and the page goes on", async ({
  open,
}) => {
  const page = await open(null);
  await keeps(page, { look: "book" });
  const { asked } = await holdSnakes(page, true);
  await page.goto(addressOf("/"));
  await isDrawing(page);
  await expect.poll(asked).toBe(1);
  for (let k = 0; k < 6; k += 1) {
    await page.mouse.move(120 + k * 20, 420);
  }
  expect(asked()).toBe(1);
  await expect(aboveOn(page)).toHaveCount(0);
  await main(page)
    .getByRole("button", { name: /^Typed realtime/u })
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();
});

/**
 * Stops the page's time once the snakes' code is on its way, and goes on until they are there. That code waits for a few
 * seconds of the page's time when it begins. On a busy computer that's only after the time has stopped, so then it takes
 * more of it.
 */
async function arrive(page: Page): Promise<void> {
  await stopTime(page);
  await goOnBy(page, 24);
  await expect(async () => {
    try {
      await expect(aboveOn(page)).toHaveCount(1, { timeout: 1_000 });
    } catch (error) {
      await goOnBy(page, 5, 1_100);
      await goOnBy(page, 24);
      throw error;
    }
  }).toPass({ timeout: 20_000 });
}

/** Opens the home page, waits for the lazy snake code to arrive, pauses time, and steps past arrival. */
async function openWithSnakes(page: Page, look: LookName): Promise<void> {
  await page.clock.install();
  await keeps(page, { look });
  const { asked, letCome } = await holdSnakes(page);
  letCome();
  await page.goto(addressOf("/"));
  await isDrawing(page);
  await expect.poll(asked).toBe(1);
  await arrive(page);
}

const FEATURE_TITLES = [
  /^Typed realtime/u,
  /^Access policies/u,
  /^Multiplayer game/u,
  /^Auth, all of it/u,
  /^Generic admin/u,
  /^Dual-mode testing/u,
  /^CI\/CD included/u,
  /^Guardrails/u,
  /^Fork in one command/u,
];

interface CleanCard {
  readonly card: Locator;
  readonly clean: string;
}
async function findCardBeforeArrival(page: Page): Promise<CleanCard[]> {
  const viewHigh = page.viewportSize()?.height ?? 800;
  await page.mouse.move(4, 300);
  await page.mouse.wheel(0, 640);
  await expect(aboveOn(page)).toHaveCount(0);

  const candidates: CleanCard[] = [];
  for (const title of FEATURE_TITLES) {
    const card = main(page).getByRole("button", { name: title });
    const box = await card.boundingBox();
    if (box === null || box.y < 165 || box.y + box.height > viewHigh - 85) continue;
    candidates.push({ card, clean: await cardShotOf(card) });
  }
  return candidates;
}

/**
 * One of these cards with a snake on it, and its picture. They lie wherever the page has room for them, so none has to be on a
 * card that one sees. But in a window that is a bit wider they all lie down anew, and the cards stay the same.
 */
async function findSnakeOn(
  page: Page,
  cards: readonly CleanCard[],
): Promise<{ readonly card: Locator; readonly withSnake: string }> {
  const { width, height } = page.viewportSize() ?? { width: 1280, height: 800 };
  for (let more = 0; more < 40; more += 2) {
    await page.setViewportSize({ width: width + more, height });
    await goOnBy(page, 6);
    for (const { card, clean } of cards) {
      const withSnake = await cardShotOf(card);
      if ((await differ(page, clean, withSnake)) > 100) return { card, withSnake };
    }
  }
  throw new Error("none lies on a card that one sees, however often they lie down anew");
}

test("whoever wants less motion has a few lying still", async ({ isMobile, open }) => {
  const page = await open(null);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await countPictures(page);
  await page.clock.install();
  await keeps(page, { look: "office" });
  const { asked, letCome } = await holdSnakes(page);
  await page.goto(addressOf("/"));
  await isDrawing(page);
  await expect.poll(asked).toBe(1);

  const candidates = isMobile ? [] : await findCardBeforeArrival(page);
  letCome();
  await arrive(page);

  if (isMobile) {
    await page.mouse.move(4, 300);
    await page.mouse.wheel(0, 880);
  } else {
    const { card, withSnake } = await findSnakeOn(page, candidates);
    const fromTop = await topOf(card);
    await page.mouse.wheel(0, 90);
    await expect.poll(() => topOf(card)).toBeCloseTo(fromTop - 90, 0);
    // The page hears of it a little later than the browser has done it, and draws only as its time goes on
    await expect(async () => {
      await goOnBy(page, 6);
      expect(
        await differ(page, withSnake, await cardShotOf(card)),
        "above-card snake moves with its card on scroll",
      ).toBeLessThan(35);
    }).toPass({ timeout: 20_000 });
  }

  await goOnBy(page, 12);
  const still = await shotOf(page);
  await page.mouse.move(4, 360);
  await page.mouse.move(4, 520);
  expect(await picturesIn(page, 10)).toBe(0);
  expect((await shotOf(page)) === still, "they stand still").toBe(true);
});

test("press, tap, and wheel all pass through them", async ({ isMobile, open }) => {
  const page = await open(null);
  await openWithSnakes(page, "quickdraw");

  const aboveBox = await aboveOn(page).boundingBox();
  const size = page.viewportSize();
  expect(aboveBox?.width).toBe(size?.width);
  expect(aboveBox?.height).toBe(size?.height);

  const title = main(page).getByRole("heading", { name: "Everything wired, nothing hidden" });
  const standard = page.getByRole("button", { name: "Standard app" });
  const [barAt, titleFrom] = [await topOf(standard), await topOf(title)];

  await page.mouse.move((size?.width ?? 390) / 2, 360);
  await page.mouse.wheel(0, 360);
  await goOnBy(page, 10);
  await expect.poll(() => topOf(title)).toBe(titleFrom - 360);
  expect(await topOf(standard)).toBe(barAt);

  const card = main(page).getByRole("button", { name: /^Typed realtime/u });
  await card.scrollIntoViewIfNeeded();
  if (isMobile) await card.tap();
  else await card.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
});

/**
 * Goes on until the engine draws nothing any more. Only the page's own time counts, 20 seconds of it at most, however long
 * the computer takes for that. A key every two seconds keeps the quiet from getting so long that one wants to fly.
 */
async function settleToRest(page: Page): Promise<void> {
  let drawn = Infinity;
  for (let k = 0; k < 10 && drawn > 0; k += 1) {
    await page.keyboard.press("Shift");
    await goOnBy(page, 28);
    drawn = await picturesIn(page, 12);
  }
  expect(drawn, "they have come to rest").toBe(0);
  expect(await picturesIn(page, 12)).toBe(0);
}

test("they rest at zero cost, make room for the mouse, and after eight quiet seconds one flies", async ({
  isMobile,
  open,
}) => {
  test.slow();
  const page = await open(null);
  await countPictures(page);
  await openWithSnakes(page, "office");

  await page.mouse.move(4, 300);
  await page.mouse.wheel(0, 1_100);
  await goOnBy(page, 12);
  await expect(treeOn(page)).not.toBeInViewport();
  await settleToRest(page);

  if (!isMobile) {
    const beforeMouse = await shotOf(page);
    for (const y of [140, 320, 520, 760]) {
      for (const x of [120, 340, 580, 820, 1040, 1210]) {
        await page.mouse.move(x, y);
        await goOnBy(page, 2);
      }
    }
    await goOnBy(page, 12);
    expect(await differ(page, beforeMouse, await shotOf(page))).toBeGreaterThan(80);
    await settleToRest(page);
  }

  await page.keyboard.press("Shift");
  await goOnBy(page, 178, 50);
  const inFlightA = await shotOf(page);
  const flightFrames = await picturesIn(page, 12, 50);
  const inFlightB = await shotOf(page);
  expect(flightFrames).toBeGreaterThanOrEqual(8);
  expect(await differ(page, inFlightA, inFlightB)).toBeGreaterThan(150);
});
