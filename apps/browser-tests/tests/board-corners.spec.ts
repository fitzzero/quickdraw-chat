// What stands around a drawing: our own things in the board's corners, and whoever knocks. Nothing
// of that lies over anything else, and all of it is in the ink that somebody has chosen.

import { createHash } from "node:crypto";
import {
  drawPage,
  hasInTheMiddle,
  openEditor,
  pageTool,
  pressTheDie,
  pressTheMiddle,
  selected,
  standInARow,
} from "../board-steps.js";
import { addressOf, expect, test } from "../fixtures.js";
import { pictureOf } from "../pages-steps.js";

test.skip(({ app }) => app.name !== "quickdraw-ui", "only the quickdraw-ui app has boards");

test("the title and Share stand in the corners, beside whoever is there", async ({
  isMobile,
  open,
  rows,
  seeded,
  server,
}) => {
  const title = "Plants, an app for people who forget to water them";
  const board = await rows.board(title, { user: "Moderate", moderator: "Moderate" });
  const page = await open("admin", `/board/${board}`);
  const share = page.getByRole("button", { name: "Share" });
  const agents = page.getByRole("button", { name: "Agents" });
  const corners = [
    page.getByRole("link", { name: "Boards" }),
    page.getByRole("heading", { name: title }),
    // a phone has its tools at the lower edge
    ...(isMobile ? [] : [page.getByRole("toolbar", { name: "Tools" })]),
  ];
  const here = page.getByRole("group", { name: "Who is here" });
  const threads = page.getByRole("button", { name: "Threads" });
  await standInARow(page, ...corners, share, agents, threads);
  // a word needs more room than a phone has
  await expect(share.getByText("Share")).toBeVisible({ visible: !isMobile });
  for (const who of ["user", "moderator"] as const) await open(who, `/board/${board}`);
  await expect(here.getByRole("button")).toHaveCount(2);
  await standInARow(page, ...corners, here, share, agents, threads);
  // with two more, a phone has a number for them and no room for "Agents", and a desk none for the words
  for (const id of [seeded.userId, seeded.adminId])
    await server.agentOf(id)("board_wait", { board });
  await expect(here.getByRole("button")).toHaveCount(isMobile ? 3 : 4);
  await standInARow(page, ...corners, here, share, threads);
  await expect(agents).toBeVisible({ visible: !isMobile });
});

test("Agents has a word only where the board has one for its threads", async ({
  isMobile,
  open,
  rows,
}) => {
  test.skip(isMobile, "a phone never has them");
  // whoever can't share has room for it in a narrow window, too
  const page = await open("user", `/board/${await rows.board("Shop", { user: "Moderate" })}`);
  const words = ["Agents", "Threads"].map((name) =>
    page.getByRole("button", { name }).getByText(name),
  );
  for (const [width, visible] of [
    [1280, true],
    [960, false],
    [1280, true],
  ] as const) {
    await page.setViewportSize({ width, height: 800 });
    for (const word of words) await expect(word).toBeVisible({ visible });
  }
});

test("the editor of a box stands below both corners, in every window", async ({
  isMobile,
  open,
  rows,
}) => {
  const title = "Plants, an app for people who forget to water them";
  const page = await open("admin", `/board/${await rows.board(title, {})}`);
  const heading = page.getByRole("heading", { name: title });
  const share = page.getByRole("button", { name: "Share" });
  const agents = page.getByRole("button", { name: "Agents" });
  await expect(heading).toBeVisible();
  await drawPage(page, "Home");
  for (const width of isMobile ? [390] : [1440, 1100, 960, 700]) {
    await page.setViewportSize({ width, height: 844 });
    await page.getByRole("button", { name: "Whole board" }).click();
    await pressTheMiddle(page);
    const editor = await openEditor(page);
    const top = (await editor.boundingBox())?.y;
    for (const one of [heading, share, agents]) {
      const { y, height } = (await one.boundingBox()) ?? { y: Number.NaN, height: 0 };
      expect(top).toBeGreaterThan(y + height);
    }
    await page.keyboard.press("Escape");
  }
});

test("somebody's knock lies over nobody who is there, no thread and no dialog", async ({
  open,
  rows,
}) => {
  const address = `/board/${await rows.board("Shop", { user: "Moderate" })}`;
  const host = await open("admin", address);
  await open("user", address);
  const guest = await open("moderator", address);
  await guest.getByRole("button", { name: "Knock" }).click();
  await expect(host.getByText("Demo Moderator would like to come in")).toBeVisible();
  await host.getByRole("button", { name: "Follow Demo User" }).click();
  await expect(host.getByRole("button", { name: "You follow Demo User" })).toBeVisible();
  // whoever presses a field or "Close" would press on the card if that lay there
  for (const [name, role, field] of [
    ["Threads", "complementary", "Begin a thread"],
    ["Share", "dialog", "Name"],
    ["Agents", "dialog", "Where does it run?"],
  ] as const) {
    await host.getByRole("button", { name }).click();
    const panel = host.getByRole(role, { name, exact: true });
    await panel.getByRole("textbox", { name: field }).click();
    await panel.getByRole("button", { name: "Close" }).click();
    await expect(panel).toBeHidden();
  }
  await host.getByRole("button", { name: "Only look" }).click();
  await expect(guest.getByText("Only to look at")).toBeVisible();
});

test("a knock stands at the edge again for whoever has lost their board with the threads open", async ({
  open,
  rows,
  seeded,
  server,
}) => {
  const id = await rows.board("Shop", { user: "Admin" });
  const [host, guest] = [
    await open("user", `/board/${id}`),
    await open("moderator", `/board/${id}`),
  ];
  await host.getByRole("button", { name: "Threads" }).click();
  await expect(host.getByRole("complementary", { name: "Threads" })).toBeVisible();
  const { boardService } = server.as(seeded.adminId);
  await boardService.unshare({ id, userId: seeded.userId });
  await expect(host.getByRole("button", { name: "Knock" })).toBeVisible();
  await boardService.share({ id, userId: seeded.userId, level: "Admin" });
  await expect(host.getByRole("heading", { name: "Shop" })).toBeVisible();
  await guest.getByRole("button", { name: "Knock" }).click();
  const card = host.getByRole("listitem", { name: "Demo Moderator" });
  await expect(card).toBeVisible();
  const { x, width } = (await card.boundingBox()) ?? { x: 0, width: 0 };
  expect(x + width).toBeGreaterThan((host.viewportSize()?.width ?? 0) - 20);
});

test("the die turns the board and back, and from the side one selects what one presses", async ({
  open,
  rows,
  seeded,
  server,
}) => {
  const board = await rows.board("Shop", {});
  const page = await open("admin", `/board/${board}`);
  const lines = "add Home: screen, 390 x 844\n  List: rest";
  await server.agentOf(seeded.adminId)("board_change", { board, lines });
  await hasInTheMiddle(page, "List");
  /** A mark for what one sees of the drawing. */
  const drawing = async (): Promise<string> => {
    const { width = 0 } = page.viewportSize() ?? {};
    const picture = await page.screenshot({ clip: { x: 0, y: 130, width, height: 400 } });
    return createHash("sha1").update(picture).digest("hex");
  };
  // The mouse is at the die from the first picture on
  await pressTheDie(page);
  await pressTheDie(page);
  let front = "";
  await expect(async () => {
    const before = front;
    front = await drawing();
    expect(front).toBe(before);
  }).toPass();
  await pressTheDie(page);
  await expect.poll(drawing).not.toBe(front);
  await pressTheMiddle(page);
  await expect(selected(page, "List")).toBeVisible();
  await pressTheDie(page);
  await expect.poll(drawing).toBe(front);
});

test("whoever may only look has a title that isn't there to press", async ({ open, rows }) => {
  const id = await rows.board("Shop", { user: "Read" });
  const page = await open("user", `/board/${id}`);
  const title = page.getByRole("button", { name: "Shop" });
  await expect(title).toBeDisabled();
  await title.hover();
  await expect(title).toHaveCSS("cursor", "default");
  await expect(title).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
});

test("the ink that somebody chooses at a board stays on their device, and the list has it too", async ({
  open,
  rows,
}) => {
  const board = `/board/${await rows.board("Shop", {})}`;
  const page = await open("admin", "/board");
  /** A spot at the edge of the list, where nothing but the ground is. */
  const ground = async (): Promise<string> => {
    await page.goto(addressOf("/board"));
    await expect(page.getByRole("link", { name: "Shop" })).toBeVisible();
    const spot = await page.screenshot({ clip: { x: 1, y: 400, width: 3, height: 3 } });
    return spot.toString("base64");
  };
  /** In the menu of the board, which opens with the ink that was chosen last. */
  const chooses = async (name: string, before: string): Promise<void> => {
    await page.goto(addressOf(board));
    await page.getByRole("button", { name: "Menu" }).click();
    const inks = page.getByRole("group", { name: "Ink" });
    await expect(inks.getByRole("button", { name: before, pressed: true })).toBeVisible();
    await inks.getByRole("button", { name }).click();
    await expect(inks.getByRole("button", { name, pressed: true })).toBeVisible();
  };
  const usual = await ground();
  await chooses("violet", "bone");
  expect(await ground()).not.toBe(usual);
  await chooses("bone", "violet");
  expect(await ground()).toBe(usual);
});

test("a board has the light that somebody has chosen for their pages, and so has what opens at it", async ({
  open,
  rows,
}) => {
  const board = `/board/${await rows.board("Shop", {})}`;
  const page = await open("admin", "/account");
  /** The board's tools, and "Share" over the board. */
  const seen = async (): Promise<string[]> => {
    await page.goto(addressOf(board));
    await expect(pageTool(page)).toBeVisible();
    const tools = await pictureOf(page.getByRole("toolbar", { name: "Tools" }));
    await page.getByRole("button", { name: "Share" }).click();
    const share = page.getByRole("dialog", { name: "Share" });
    await expect(share.getByText("Demo Admin")).toBeVisible();
    return [tools, await pictureOf(share)];
  };
  const byDay = await seen();
  await page.emulateMedia({ colorScheme: "dark" });
  const atNight = await seen();
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto(addressOf("/account"));
  await page.getByRole("switch", { name: "Dark Mode" }).click();
  await expect(page.getByRole("switch", { name: "Dark Mode" })).toBeChecked();
  const chosen = await seen();
  expect(chosen.map((picture, k) => picture === atNight[k])).toEqual([true, true]);
  expect(chosen.map((picture, k) => picture === byDay[k])).toEqual([false, false]);
});

test("on paper there's only the board", async ({ open, rows }) => {
  const page = await open("admin", `/board/${await rows.board("Shop", {})}`);
  const title = page.getByRole("heading", { name: "Shop" });
  await expect(title).toBeVisible();
  await page.emulateMedia({ media: "print" });
  await expect(title).toBeHidden();
  await expect(page.getByRole("toolbar")).toBeHidden();
  await page.emulateMedia({ media: "screen" });
  await expect(title).toBeVisible();
});
