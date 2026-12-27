import type { Page } from "playwright/test";
import { STANDARD } from "../apps.js";
import { addressOf, expect, test } from "../fixtures.js";

test.skip(({ app }) => app.name !== "experimental", "only the experimental app has boards");

/** What stands there instead of a board that nobody has shared with this person. */
const CLOSED = "This board isn't shared with you, or there's none here.";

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

/** Presses a button of the bar. On a phone, some of them are behind "More". */
async function pressInBar(page: Page, name: string): Promise<void> {
  const button = page.getByRole("button", { name, exact: true });
  const more = page.getByRole("button", { name: "More", exact: true });
  await expect(async () => {
    if (!(await button.isVisible())) await more.click({ timeout: 500 });
    await button.click({ timeout: 500 });
  }).toPass();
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

test("one deletes one's own board, or leaves another's, and everybody there sees it", async ({
  api,
  demo,
  open,
  rows,
}) => {
  const shop = await rows.board("Shop", { user: "Moderate" });
  const others = api.as(demo.userId).boardService;
  const { id } = await others.create({ title: "Garden" });
  await others.share({ id, userId: demo.adminId, level: "Moderate" });
  const [list, elsewhere, guest] = [
    await open("admin", "/board"),
    await open("admin", "/board"),
    await open("user", `/board/${shop}`),
  ];
  await expect(guest.getByRole("heading", { name: "Shop" })).toBeVisible();

  const more = list.getByRole("button", { name: "Delete Shop" });
  const asks = list.getByRole("dialog", { name: "Delete “Shop”?" });
  await more.click();
  await expect(asks.getByText("Demo User loses it too.")).toBeVisible();
  await asks.getByRole("button", { name: "Keep it" }).click();
  await expect(asks).toBeHidden();
  await expect(more).toBeFocused();
  await more.click();
  api.refuseNext("delete");
  await asks.getByRole("button", { name: "Delete" }).click();
  await expect(asks.getByText("That didn't work. Try again.")).toBeVisible();
  await asks.getByRole("button", { name: "Delete" }).click();
  await expect(guest.getByText("This board was deleted.")).toBeVisible();
  await expect(guest.getByRole("toolbar")).toHaveCount(0);
  for (const page of [list, elsewhere]) {
    await expect(page.getByRole("list").getByRole("link")).toHaveText([/^Garden/]);
  }

  await elsewhere.getByRole("button", { name: "Leave Garden" }).click();
  const leaves = elsewhere.getByRole("dialog", { name: "Leave “Garden”?" });
  await expect(leaves.getByText("Demo User can let you in again.")).toBeVisible();
  await leaves.getByRole("button", { name: "Leave" }).click();
  for (const page of [list, elsewhere]) {
    await expect(page.getByText("No boards yet. Make one, and draw.")).toBeVisible();
  }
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

test("a board goes into any chat, and the answer is there for everybody, as one step", async ({
  open,
  rows,
}) => {
  const board = await rows.board("Shop", { user: "Moderate" });
  const [one, other] = [
    await open("admin", `/board/${board}`),
    await open("user", `/board/${board}`),
  ];
  await drawPage(other, "Home");
  await hasInTheMiddle(one, "Home");
  const context = one.context();
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await pressInBar(one, "Copy for an agent");
  await expect(one.getByText("The whole board is copied.")).toBeVisible();
  // some other program with a field to write in
  const chat = await context.newPage();
  await chat.setContent("<textarea></textarea>");
  const field = chat.getByRole("textbox");
  await field.press("ControlOrMeta+v");
  // the drawing, and the language that an answer has to be in
  await expect(field).toHaveValue(/^Home: screen/mu);
  await expect(field).toHaveValue(/line up/u);

  const lines = ["Help", "Map", "Cart"].map((name) => `add ${name}: screen, 390 x 844`);
  await field.fill(`Three pages:\n\`\`\`\n${lines.join("\n")}\n\`\`\`\nPaste that on the board.`);
  await field.press("ControlOrMeta+a");
  await field.press("ControlOrMeta+c");
  await one.bringToFront();
  await pressInBar(one, "Paste");
  // with so many pages, one finds each of them by its name
  const pages = other.getByRole("button", { name: "Pages", exact: true });
  await pages.click();
  await other.getByRole("textbox", { name: "Find a page" }).fill("he");
  await other.keyboard.press("Enter");
  await expect(other.getByRole("button", { name: "Name: Help" })).toBeVisible();
  await one.getByRole("button", { name: "Undo" }).click();
  await expect(pages).toBeHidden();
  await expect(other.getByRole("button", { name: "Name: Help" })).toBeHidden();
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

test.describe("an agent at a board", () => {
  test("it puts pages in a row, and takes that back", async ({ api, demo, open, rows }) => {
    const board = await rows.board("Shop", {});
    const page = await open("admin", `/board/${board}`);
    await expect(page.getByRole("heading", { name: "Shop" })).toBeVisible();
    const agent = api.agentOf(demo.adminId);
    const screens = ["Home", "Pay", "Cart"].map((name) => `add ${name}: screen, 390 x 844`);
    await agent("board_change", { board, lines: screens.join("\n") });
    await hasInTheMiddle(page, "Pay");
    await agent("board_change", { board, lines: 'line up "1 Shop": Home, Cart, Pay' });
    await hasInTheMiddle(page, "Cart");
    expect(await agent("board_undo", { board })).toContain('Taken back:\n  "1 Shop" is gone');
    await hasInTheMiddle(page, "Pay");
  });

  test("it reads which button is on, or can't be used", async ({ api, demo, open, rows }) => {
    const board = await rows.board("Shop", {});
    const page = await open("admin", `/board/${board}`);
    const agent = api.agentOf(demo.adminId);
    const save = "add Home.Save: button, rest";
    await agent("board_change", { board, lines: `add Home: screen, 390 x 844\n${save}` });
    const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
    await hasInTheMiddle(page, "Save");
    await page.mouse.click(width / 2, height / 2);
    for (const fact of ["On", "Disabled"]) {
      await pressInBar(page, "What it is");
      await page.getByRole("button", { name: fact, exact: true }).click();
    }
    await expect
      .poll(() => agent("board_read", { board }))
      .toMatch(/^ {2}Save: button, rest, on, disabled$/mu);
  });
});

test.describe("what one says at a board", () => {
  test("reaches the agent at once, with the box that it's about", async ({
    api,
    demo,
    open,
    rows,
  }) => {
    const board = await rows.board("Shop", { user: "Moderate" });
    const agent = api.agentOf(demo.adminId);
    await agent("board_wait", { board });
    const lines = "add Home: screen, 390 x 844\n  Plant: rest";
    await agent("board_change", { board, lines });
    const page = await open("user", `/board/${board}`);
    await hasInTheMiddle(page, "Plant");
    const wait = agent("board_wait", { board });
    const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
    await page.mouse.click(width / 2, height / 2);
    await page.getByRole("button", { name: "Say something" }).click();
    await page.keyboard.type("Make this green");
    await page.keyboard.press("Enter");
    expect(await wait).toMatch(
      /^Demo User tells you in "Make this green", 1 = Home\.Plant: "Make this green"\nIt's your turn/u,
    );
    // it has heard that, and has nothing drawn yet
    await expect(page.getByText("Demo Admin's agent is thinking")).toBeVisible();
    await agent("board_say", { board, says: "Like [Plant] on the first page?" });
    await expect(page.getByText(/^Like .* on the first page\?$/u)).toBeVisible();
  });

  test("answers an agent's question, and is there again after a deploy", async ({
    api,
    demo,
    open,
    rows,
  }) => {
    const board = await rows.board("Shop", { user: "Read" });
    const agent = api.agentOf(demo.adminId);
    await agent("board_wait", { board });
    await agent("board_change", { board, lines: "add Home: screen, 390 x 844\n  Plant: row" });
    // whoever may only look can answer as well
    const page = await open("user", `/board/${board}`);
    await expect(page.getByRole("heading", { name: "Shop" })).toBeVisible();
    await agent("board_ask", { board, box: "Plant", question: "Water it every day?" });
    await page.getByText("Demo Admin's agent asks: Water it every day?").click();
    const wait = agent("board_wait", { board });
    await page.getByRole("textbox", { name: "Answer" }).click();
    await page.keyboard.type("Once a week");
    await page.keyboard.press("Enter");
    expect(await wait).toContain(
      'Demo User answers your question "Water it every day?" in "Water it every day?", 1 = Home.Plant: "Once a week"',
    );
    await api.stop();
    await api.start();
    const other = await open("admin", `/board/${board}`);
    await other.getByRole("button", { name: "Threads" }).click();
    await expect(other.getByText("Once a week")).toBeVisible();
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
    const words = page.getByText(CLOSED);
    await expect(words).toBeVisible();
    await expect(page.getByRole("toolbar")).toHaveCount(0);
    await page.reload();
    await expect(words).toBeVisible();
    await page.getByRole("link", { name: "Boards" }).click();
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

test("nothing of a board stays on a page whose session has ended", async ({ open, rows }) => {
  const board = `/board/${await rows.board("Shop", { user: "Admin" })}`;
  const [here, asleep, list] = [
    await open("user", board),
    await open("user", board),
    await open("user", "/board"),
  ];
  for (const page of [here, asleep]) await expect(page).toHaveTitle("Shop");
  await expect(list.getByRole("link", { name: /^Shop/ })).toBeVisible();
  await here.getByRole("button", { name: "Share" }).click();
  await expect(here.getByRole("dialog", { name: "Share" }).getByText("Demo Admin")).toBeVisible();

  await asleep.context().setOffline(true);
  const account = await open("user", "/board");
  await account.goto(addressOf(STANDARD, "/account"));
  await account.getByRole("button", { name: "Sign Out All Devices" }).click();
  await account.getByRole("dialog").getByRole("button", { name: "Sign Out All Devices" }).click();
  /** Not even hidden: some tools read that, too. */
  const forgets = async (page: Page) => {
    await expect(page.getByText("You are signed out.")).toBeVisible({ timeout: 15_000 });
    for (const words of ["Shop", "Demo Admin"]) await expect(page.getByText(words)).toHaveCount(0);
    await expect(page.getByRole("toolbar")).toHaveCount(0);
    await expect(page).not.toHaveTitle("Shop");
  };
  await forgets(here);
  await forgets(list);
  await asleep.context().setOffline(false);
  await forgets(asleep);
});

test("somebody is let in by name, and their page opens and closes by itself", async ({
  app,
  open,
  rows,
}) => {
  const address = `/board/${await rows.board("Shop", {})}`;
  const [host, guest] = [await open("admin", address), await open("user", address)];
  await expect(guest.getByText(CLOSED)).toBeVisible();
  const opens = host.getByRole("button", { name: "Share" });
  await opens.click();
  const panel = host.getByRole("dialog", { name: "Share" });
  await expect(panel.getByText("Owner")).toBeVisible();
  await expect(panel.getByRole("listitem")).toHaveCount(1);
  const name = panel.getByRole("textbox", { name: "Name" });
  await name.fill("Demo");
  await host.keyboard.press("Enter");
  await expect(panel.getByText("Nobody here is called “Demo”.")).toBeVisible();
  await name.fill("Demo user");
  await panel.getByRole("button", { name: "Add", exact: true }).click();
  await expect(name).toHaveValue("");

  await expect(guest.getByRole("heading", { name: "Shop" })).toBeVisible();
  await expect(guest.getByRole("button", { name: "Share" })).toBeHidden();
  await drawPage(guest, "Home");
  await panel.getByRole("button", { name: "Draws" }).click();
  await expect(guest.getByText("Only to look at")).toBeVisible();
  await expect(panel.getByRole("button", { name: "Only looks" })).toBeVisible();
  await panel.getByRole("button", { name: "Take Demo User off this board" }).click();
  await expect(guest.getByText(CLOSED)).toBeVisible();
  await expect(guest.getByRole("toolbar")).toHaveCount(0);
  await expect(panel.getByRole("listitem")).toHaveCount(1);

  await host.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await panel.getByRole("button", { name: "Copy the address" }).click();
  await expect(panel.getByRole("button", { name: "Copied" })).toBeVisible();
  await name.click();
  await host.keyboard.press("ControlOrMeta+V");
  await expect(name).toHaveValue(addressOf(app, address));
  await panel.getByRole("button", { name: "Close" }).click();
  await expect(opens).toBeFocused();
  await hasInTheMiddle(host, "Home");
});

test("whoever has only the address knocks, and hears nothing until somebody lets them in", async ({
  open,
  rows,
}) => {
  const address = `/board/${await rows.board("Shop", {})}`;
  const [host, guest] = [await open("admin", address), await open("user", address)];
  const atDoor = host.getByRole("list", { name: "At the door" });
  const waits = guest.getByText("Whoever can let you in sees that you're here");
  await expect(guest.getByText(CLOSED)).toBeVisible();
  await guest.getByRole("button", { name: "Knock" }).click();
  await expect(waits).toBeVisible();
  await expect(atDoor.getByText("Demo User would like to come in")).toBeVisible();

  // whoever has just copied the address in the panel sees it there, too
  await host.getByRole("button", { name: "Share" }).click();
  const panel = host.getByRole("dialog", { name: "Share" });
  await expect(panel.getByRole("listitem")).toHaveCount(1);
  await atDoor.getByRole("button", { name: "Only look" }).click();
  await expect(guest.getByText("Only to look at")).toBeVisible();
  await expect(atDoor.getByRole("listitem")).toHaveCount(0);
  await expect(panel.getByRole("button", { name: "Only looks" })).toBeVisible();

  await panel.getByRole("button", { name: "Take Demo User off this board" }).click();
  await guest.getByRole("button", { name: "Knock" }).click();
  await atDoor.getByRole("button", { name: "No" }).click();
  await expect(atDoor.getByRole("listitem")).toHaveCount(0);
  await expect(waits).toBeVisible();
  await expect(panel.getByRole("listitem")).toHaveCount(1);
});

test("of many at the door one sees three, and how many more there are", async ({ open, rows }) => {
  const address = `/board/${await rows.board("Shop", {})}`;
  const host = await open("admin", address);
  for (const name of ["Ann", "Bea", "Cem", "Dora", "Emil"]) {
    const guest = await open({ id: await rows.user(name) }, address);
    await guest.getByRole("button", { name: "Knock" }).click();
    await expect(guest.getByText("Whoever can let you in")).toBeVisible();
  }
  const atDoor = host.getByRole("list", { name: "At the door" });
  const cards = atDoor.getByText(/ would like to come in$/);
  await expect(cards).toHaveText([/^Ann/, /^Bea/, /^Cem/]);
  await expect(atDoor.getByText("And 2 more")).toBeVisible();
  const ann = atDoor.getByRole("listitem", { name: "Ann" });
  await ann.getByRole("button", { name: "No" }).click();
  await expect(cards).toHaveText([/^Bea/, /^Cem/, /^Dora/]);
  await expect(atDoor.getByText("And 1 more")).toBeVisible();
});

test("somebody's knock leaves room for whoever is there", async ({ open, rows }) => {
  const address = `/board/${await rows.board("Shop", { user: "Moderate" })}`;
  const host = await open("admin", address);
  await open("user", address);
  const guest = await open("moderator", address);
  await guest.getByRole("button", { name: "Knock" }).click();
  await expect(host.getByText("Demo Moderator would like to come in")).toBeVisible();
  await host.getByRole("button", { name: "Follow Demo User" }).click();
  await expect(host.getByRole("button", { name: "You follow Demo User" })).toBeVisible();
});

test("nobody learns whether there's a board at an address", async ({ open, rows }) => {
  const [real, none] = [
    await open("user", `/board/${await rows.board("Shop", {})}`),
    await open("user", "/board/cmy000000000000000000000"),
  ];
  const sees = async (page: Page) => {
    const main = page.getByRole("main");
    await expect(page.getByText(CLOSED)).toBeVisible();
    const before = [await page.title(), await main.innerText()];
    await page.getByRole("button", { name: "Knock" }).click();
    await expect(page.getByText("Whoever can let you in")).toBeVisible();
    return [...before, await page.title(), await main.innerText()];
  };
  expect(await sees(real)).toEqual(await sees(none));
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
