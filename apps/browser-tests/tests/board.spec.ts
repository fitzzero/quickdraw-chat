import type { Page } from "playwright/test";
import { addressOf, expect, test } from "../fixtures.js";

test.skip(({ app }) => app.name !== "experimental", "only the experimental app has boards");

/** Draws a new page, and gives it a name. */
async function drawPage(page: Page, name: string): Promise<void> {
  await page.getByRole("button", { name: "New page" }).click();
  await page.keyboard.type(name);
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
}

/** Waits until this lies in the middle of the board: a press there selects it, and the bar says its name. */
async function hasInTheMiddle(page: Page, name: string): Promise<void> {
  const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
  const said = page.getByRole("button", { name: `Name: ${name}` });
  await expect(async () => {
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Whole board" }).click({ timeout: 500 });
    await page.mouse.click(width / 2, height / 2);
    await expect(said).toBeVisible({ timeout: 500 });
  }).toPass();
  await page.keyboard.press("Escape");
}

test.describe("the list of boards", () => {
  test("signed out: it leads to the sign-in and back", async ({ app, open }) => {
    const page = await open(null, "/board");
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.getByRole("button", { name: "Continue as demo user" }).click();
    await page.getByRole("link", { name: "Demo Moderator" }).click();
    await expect(page.getByText("No boards yet. Make one, and draw.")).toBeVisible();
    await expect(page).toHaveURL(addressOf(app, "/board"));
  });

  test("New makes one, or says that it couldn't, and leads there", async ({ api, app, open }) => {
    const page = await open("user", "/board");
    await page.getByRole("button", { name: "New" }).click();
    const form = page.getByRole("dialog", { name: "New board" });
    await expect(form.getByRole("button", { name: "Create" })).toBeDisabled();
    await form.getByRole("textbox", { name: "Title" }).fill("Plants");
    api.refuseNext("create");
    await page.keyboard.press("Enter");
    await expect(form.getByText("It wasn't made. Try again.")).toBeVisible();
    await form.getByRole("button", { name: "Create" }).click();
    await expect(page).not.toHaveURL(addressOf(app, "/board"));
    await page.goBack();
    await expect(page.getByRole("link", { name: "Plants, Just now" })).toBeVisible();
  });

  test("it's alive: somebody shares a board, and takes it back", async ({ api, demo, open }) => {
    const { boardService } = api.as(demo.adminId);
    await api.as(demo.userId).boardService.create({ title: "Mine" });
    const page = await open("user", "/board");
    const boards = page.getByRole("list").getByRole("link");
    await expect(boards).toHaveText(["MineJust now"]);
    const { id } = await boardService.create({ title: "Shop" });
    await boardService.share({ id, userId: demo.userId, level: "Moderate" });
    await expect(boards).toHaveText(["ShopDemo Admin's · Just now", "MineJust now"]);
    await boardService.unshare({ id, userId: demo.userId });
    await expect(boards).toHaveText(["MineJust now"]);
  });
});

test.describe("one board", () => {
  test("two people and an agent draw on it, and see each other's strokes at once", async ({
    api,
    demo,
    open,
    rows,
  }) => {
    const board = await rows.board("Shop", { user: "Moderate" });
    const [one, other] = [
      await open("admin", `/board/${board}`),
      await open("user", `/board/${board}`),
    ];
    await drawPage(one, "Home");
    await hasInTheMiddle(other, "Home");
    const agent = api.agentOf(demo.adminId);
    expect(await agent("board_wait", { board })).toContain("Here: Demo Admin, Demo User");
    await agent("board_change", { board, lines: "add Home.List: rest" });
    await hasInTheMiddle(one, "List");
    await hasInTheMiddle(other, "List");
  });

  test("what somebody draws without a connection isn't lost", async ({ api, demo, open, rows }) => {
    const board = await rows.board("Shop", { user: "Moderate" });
    const [one, other] = [
      await open("admin", `/board/${board}`),
      await open("user", `/board/${board}`),
    ];
    await expect(one.getByRole("heading", { name: "Shop" })).toBeVisible();
    await one.context().setOffline(true);
    await drawPage(one, "Home");
    await one.context().setOffline(false);
    await hasInTheMiddle(other, "Home");
    const read = await api.agentOf(demo.adminId)("board_read", { board });
    expect(read.match(/^Home: screen/gmu)).toHaveLength(1);
  });

  test("a new title reaches everybody, and stays in its field until it's stored", async ({
    api,
    open,
    rows,
  }) => {
    const board = await rows.board("Shop", { user: "Read" });
    const [one, other] = [
      await open("admin", `/board/${board}`),
      await open("user", `/board/${board}`),
    ];
    await expect(other.getByRole("button", { name: "Shop" })).toBeDisabled();
    await one.getByRole("button", { name: "Shop" }).click();
    const field = one.getByRole("textbox", { name: "Title" });
    await field.fill("Corner shop");
    api.refuseNext("update");
    await one.keyboard.press("Enter");
    await expect(field).toHaveAttribute("aria-invalid", "true");
    await one.keyboard.press("Enter");
    await expect(other.getByRole("heading", { name: "Corner shop" })).toBeVisible();
    await expect(other).toHaveTitle("Corner shop");
    await expect(field).toBeHidden();
  });
});

test.describe("who may see a board", () => {
  test("whoever may only look has nothing to draw with, until that changes", async ({
    api,
    demo,
    open,
    rows,
  }) => {
    const id = await rows.board("Shop", { user: "Read" });
    const page = await open("user", `/board/${id}`);
    const draws = page.getByRole("button", { name: "New page" });
    await expect(page.getByText("Only to look at")).toBeVisible();
    await expect(page.getByText("Nothing here yet.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Whole board" })).toBeVisible();
    await expect(draws).toBeHidden();
    await expect(page.getByRole("button", { name: "Shop" })).toBeDisabled();

    const { boardService } = api.as(demo.adminId);
    await boardService.setLevel({ id, userId: demo.userId, level: "Moderate" });
    await expect(page.getByText("You can draw on this board now.")).toBeVisible();
    await expect(page.getByText("Only to look at")).toBeHidden();
    await expect(page.getByRole("button", { name: "Shop" })).toBeEnabled();
    await expect(draws).toBeVisible();
    await boardService.setLevel({ id, userId: demo.userId, level: "Read" });
    await expect(page.getByText("You can only look at this board now.")).toBeVisible();
    await expect(draws).toBeHidden();
  });

  test("whoever isn't invited, or not any more, sees that and no board", async ({
    api,
    app,
    demo,
    open,
    rows,
  }) => {
    const id = await rows.board("Shop", { user: "Moderate" });
    const page = await open("user", `/board/${id}`);
    await expect(page.getByRole("heading", { name: "Shop" })).toBeVisible();
    await api.as(demo.adminId).boardService.unshare({ id, userId: demo.userId });
    const words = page.getByText("There's no board here, or nobody has shared it with you.");
    await expect(words).toBeVisible();
    await expect(page.getByRole("toolbar")).toHaveCount(0);
    await page.reload();
    await expect(words).toBeVisible();
    await page.getByRole("button", { name: "Your boards" }).click();
    await expect(page).toHaveURL(addressOf(app, "/board"));
  });

  test("signed out: it leads to the sign-in, and back to the same board", async ({
    open,
    rows,
  }) => {
    const page = await open(null, `/board/${await rows.board("Shop", { user: "Read" })}`);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.getByRole("button", { name: "Continue as demo user" }).click();
    await page.getByRole("link", { name: "Demo User" }).click();
    await expect(page.getByRole("heading", { name: "Shop" })).toBeVisible();
  });
});

test("a key for an agent on another machine: made once, used, and taken back", async ({
  api,
  open,
  rows,
}) => {
  const page = await open("user", `/board/${await rows.board("Shop", { user: "Moderate" })}`);
  const opens = page.getByRole("button", { name: "Agents" });
  await opens.click();
  const keys = page.getByRole("dialog", { name: "Agents", exact: true });
  await expect(keys.getByText("No agent has a key yet.")).toBeVisible();
  const name = keys.getByRole("textbox", { name: "Where does it run?" });
  await name.fill("My PC");
  await page.keyboard.press("Enter");
  await expect(keys.getByText("You see them only now.")).toBeVisible();
  const lines = keys.getByText(/^BOARD_URL=http\S+\s+BOARD_KEY=board_\S+$/u);
  const [, key = ""] = (await lines.textContent())?.split("BOARD_KEY=") ?? [];
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await keys.getByRole("button", { name: "Copy" }).click();
  await expect(keys.getByRole("button", { name: "Copied" })).toBeVisible();
  await keys.getByRole("button", { name: "Done" }).click();
  await expect(lines).toBeHidden();
  // both lines were copied, and the field takes the beginning of them
  await name.click();
  await page.keyboard.press("ControlOrMeta+V");
  await expect(name).toHaveValue(/^BOARD_URL=http:\/\/localhost:4000 ?BOARD_KEY=board_/u);

  const lists = async (): Promise<number> => {
    const { status } = await fetch(
      `http://127.0.0.1:${String(api.port)}/agents/boardService/list`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
        body: "{}",
      },
    );
    return status;
  };
  expect(await lists()).toBe(200);
  await keys.getByRole("button", { name: "Close" }).click();
  await expect(keys).toBeHidden();
  await opens.click();
  await expect(keys.getByText("Last used: Just now")).toBeVisible();
  await keys.getByRole("button", { name: "Take back" }).click();
  await expect(keys.getByText("No agent has a key yet.")).toBeVisible();
  expect(await lists()).toBe(401);
  await page.keyboard.press("Escape");
  await expect(keys).toBeHidden();
  await expect(opens).toBeFocused();
});
