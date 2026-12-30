// One chat as the quickdraw-ui app has it. What both apps do there is in chat.spec.ts, and this is
// the rest.

import type { Locator } from "playwright/test";
import { addressOf, expect, test } from "../fixtures.js";
import { holdAnswers, isTaken } from "../pages-steps.js";
import { main, menu, say, staysPut, topOf } from "../steps.js";

test.skip(({ app }) => app.name !== "quickdraw-ui", "only the quickdraw-ui app does all of this");

const SEEDED = "Sign in as any of us through the mock OAuth picker on the login page.";

test("the bar and the tab say what it's called, also when somebody gives it another name", async ({
  api,
  demo,
  open,
}) => {
  const page = await open("user", `/chats/${demo.chatId}`);
  // On a desk it's there once more, beside the chat
  const inBar = (name: string): Locator => page.getByRole("banner").getByRole("heading", { name });
  await expect(inBar("Welcome 👋")).toBeVisible();
  await expect(page).toHaveTitle("Welcome 👋");
  await api.as(demo.adminId).chatService.updateTitle({ id: demo.chatId, title: "Release day" });
  await expect(inBar("Release day")).toBeVisible();
  await expect(page).toHaveTitle("Release day");
  await menu(page, "Chats");
  await expect(page.getByRole("heading", { name: "Your Chats" })).toBeVisible();
  await expect(page).toHaveTitle("Your Chats");
  await expect(inBar("Release day")).toBeHidden();
});

test("on paper, a chat has the whole width", async ({ demo, isMobile, open, viewport }) => {
  const page = await open("user", `/chats/${demo.chatId}`);
  await expect(page.getByText("Open two browsers with different demo users")).toBeVisible();
  const [menuLink, members] = [
    page.getByRole("link", { name: "Home", exact: true }),
    page.getByText("Members", { exact: true }),
  ];
  await expect(menuLink).toBeVisible({ visible: !isMobile });
  await expect(members).toBeVisible({ visible: !isMobile });
  await page.emulateMedia({ media: "print" });
  await expect(menuLink).toBeHidden();
  await expect(members).toBeHidden();
  const { x = 0, width = 0 } = (await main(page).boundingBox()) ?? {};
  expect(x).toBeLessThan(30);
  expect((viewport?.width ?? 0) - x - width).toBeLessThan(30);
  // And it still says which chat that is
  await expect(page.getByRole("banner").getByRole("heading", { name: "Welcome 👋" })).toBeVisible();
});

test("signed out, one reads that, signs in, and is in the chat", async ({ demo, open }) => {
  const path = `/chats/${demo.chatId}`;
  const page = await open(null, path);
  await expect(page.getByRole("heading", { name: "Sign In Required" })).toBeVisible();
  await main(page).getByRole("link", { name: "Sign In" }).click();
  await page.getByRole("button", { name: "Continue as demo user" }).click();
  await page.getByRole("link", { name: "Demo User" }).click();
  await expect(page).toHaveURL(addressOf(path));
  await expect(page.getByText(SEEDED)).toBeVisible();
});

test("a session that ends elsewhere takes the chat along, and its name", async ({ demo, open }) => {
  const page = await open("user", `/chats/${demo.chatId}`);
  await expect(page.getByText(SEEDED)).toBeVisible();
  const account = await open("user", "/nowhere");
  await account.goto(addressOf("/account"));
  await account.getByRole("button", { name: "Sign Out All Devices" }).click();
  await account.getByRole("dialog").getByRole("button", { name: "Sign Out All Devices" }).click();
  await expect(page.getByRole("heading", { name: "Sign In Required" })).toBeVisible();
  await expect(page).toHaveTitle("Sign In Required");
  await expect(page.getByText("Welcome 👋")).toBeHidden();
});

test.describe("whoever signs out in one window, and comes back to a chat in another one", () => {
  /** A chat with a message that somebody has begun, and another window of theirs, where they sign out. */
  async function signOut({
    demo,
    open,
  }: Pick<Parameters<Parameters<typeof test>[2]>[0], "demo" | "open">) {
    const page = await open("user", `/chats/${demo.chatId}`);
    await expect(page.getByText(SEEDED)).toBeVisible();
    await page.getByRole("textbox", { name: "Message" }).fill("Half a thought");
    const other = await page.context().newPage();
    await other.goto(addressOf("/account"));
    await other.getByRole("button", { name: "Sign Out All Devices" }).click();
    const question = other.getByRole("dialog");
    await question.getByRole("button", { name: "Sign Out All Devices" }).click();
    await expect(page.getByRole("heading", { name: "Sign In Required" })).toBeVisible();
    await expect(page).toHaveURL(addressOf(`/chats/${demo.chatId}`));
    const comeBack = (): Promise<void> =>
      // oxlint-disable-next-line project/by-role-and-name -- for Playwright, each window always has the focus
      page.evaluate(() => {
        window.dispatchEvent(new Event("focus"));
      });
    const signIn = async (name: string): Promise<void> => {
      // That window has gone there by itself
      await expect(other).toHaveURL(addressOf("/auth/login"));
      await other.getByRole("button", { name: "Continue as demo user" }).click();
      await other.getByRole("link", { name }).click();
      await expect(other).toHaveURL(addressOf("/"));
    };
    return { page, comeBack, signIn };
  }

  test("finds it as it was once they have signed in there again", async ({ demo, open }) => {
    const { page, comeBack, signIn } = await signOut({ demo, open });
    await comeBack();
    await expect(page.getByRole("heading", { name: "Sign In Required" })).toBeVisible();
    await signIn("Demo User");
    await comeBack();
    await expect(page.getByText(SEEDED)).toBeVisible();
    const field = page.getByRole("textbox", { name: "Message" });
    await expect(field).toHaveValue("Half a thought");
    await page.getByRole("button", { name: "Send message" }).click();
    const messages = page.getByRole("list", { name: "Message" });
    await expect(messages.getByText("Half a thought")).toBeVisible();
    await expect(field).toHaveValue("");
  });

  test("and somebody else finds nothing of theirs", async ({ demo, open }) => {
    const { page, comeBack, signIn } = await signOut({ demo, open });
    await signIn("Demo Admin");
    const isAnew = page.waitForEvent("load");
    await comeBack();
    await isAnew;
    await expect(page.getByText(SEEDED)).toBeVisible();
    await expect(page.getByRole("textbox", { name: "Message" })).toHaveValue("");
  });
});

test("what I send is there at once, and nothing moves when the server has it", async ({
  open,
  rows,
}) => {
  const id = await rows.chat("Weekend", { user: "Read" });
  const page = await open("user", "/nowhere");
  const { letGo } = await holdAnswers(page, "postMessage");
  await page.goto(addressOf(`/chats/${id}`));
  const field = page.getByRole("textbox", { name: "Message" });
  await field.fill("I'll bring the lamps");
  await field.press("Enter");
  const words = page.getByText("I'll bring the lamps");
  await expect(words).toBeVisible();
  await expect(page.getByText("Sending…")).toBeVisible();
  await expect(field).toBeFocused();
  await expect(field).toHaveValue("");
  // The next one waits for it
  await field.fill("And a cake");
  await expect(page.getByRole("button", { name: "Send message" })).toBeDisabled();
  await staysPut(words, async () => {
    letGo();
    await expect(page.getByText("Sending…")).toBeHidden();
  });
  await expect(words).toHaveCount(1);
  await field.press("Enter");
  await expect(page.getByText("And a cake")).toBeVisible();
});

test.describe("Enter before the messages are there", () => {
  /** A chat whose messages only come with `letGo`, and the field in it. */
  async function openEarly({
    open,
    rows,
  }: Pick<Parameters<Parameters<typeof test>[2]>[0], "open" | "rows">) {
    const path = `/chats/${await rows.chat("Weekend", { admin: "Admin", user: "Read" })}`;
    const page = await open("user", "/nowhere");
    const { letGo } = await holdAnswers(page, "byChat");
    await page.goto(addressOf(path));
    await isTaken(page);
    return { page, path, letGo, field: page.getByRole("textbox", { name: "Message" }) };
  }
  test("sends what stands in the field once they are, and only once", async ({ open, rows }) => {
    const { page, field, letGo } = await openEarly({ open, rows });
    await field.fill("I'll bring the lamps");
    await field.press("Enter");
    await field.press("Enter");
    await expect(field).toHaveValue("I'll bring the lamps");
    // Until then, one can still change it
    await field.fill("I'll bring the cake");
    letGo();
    await expect(page.getByText("I'll bring the cake")).toBeVisible();
    await expect(page.getByText("Sending…")).toBeHidden();
    await expect(page.getByText("I'll bring")).toHaveCount(1);
    await expect(field).toHaveValue("");
  });

  test("sends nothing when somebody has emptied the field since then", async ({ open, rows }) => {
    const { page, field, letGo } = await openEarly({ open, rows });
    await field.fill("I'll bring the lamps");
    await field.press("Enter");
    await field.fill("");
    await field.fill("Who has the");
    letGo();
    await expect(page.getByText("No messages yet. Start the conversation!")).toBeVisible();
    await expect(field).toHaveValue("Who has the");
    await field.fill("Who has the key?");
    await field.press("Enter");
    await expect(page.getByText("Who has the key?")).toBeVisible();
    await expect(page.getByText("Sending…")).toBeHidden();
    await expect(page.getByText("I'll bring the lamps")).toHaveCount(0);
  });

  test("sends it as well for whoever has gone on by then", async ({ open, rows }) => {
    const { page, path, field, letGo } = await openEarly({ open, rows });
    await field.fill("I'll bring the lamps");
    await field.press("Enter");
    await menu(page, "Home");
    await expect(field).toBeHidden();
    letGo();
    const other = await open("admin", path);
    await expect(other.getByText("I'll bring the lamps")).toBeVisible();
    await page.goBack();
    await expect(page.getByText("I'll bring the lamps")).toHaveCount(1);
    await expect(field).toHaveValue("");
  });
});

test("Enter while the last message is still on its way sends the next one after it", async ({
  open,
  rows,
}) => {
  const id = await rows.chat("Weekend", { user: "Read" });
  const page = await open("user", "/nowhere");
  const { letGo } = await holdAnswers(page, "postMessage");
  await page.goto(addressOf(`/chats/${id}`));
  const field = page.getByRole("textbox", { name: "Message" });
  await field.fill("I'll bring the lamps");
  await field.press("Enter");
  await expect(page.getByText("Sending…")).toBeVisible();
  await field.fill("And a cake");
  await field.press("Enter");
  await expect(field).toHaveValue("And a cake");
  letGo();
  const [lamps, cake] = [page.getByText("I'll bring the lamps"), page.getByText("And a cake")];
  await expect(cake).toBeVisible();
  await expect(page.getByText("Sending…")).toBeHidden();
  expect(await topOf(lamps)).toBeLessThan(await topOf(cake));
  await expect(lamps).toHaveCount(1);
  await expect(cake).toHaveCount(1);
  await expect(field).toHaveValue("");
});

test("whoever has sent something writes the next one, with the mouse, the keys or a finger", async ({
  demo,
  isMobile,
  open,
}) => {
  const page = await open("user", `/chats/${demo.chatId}`);
  const field = page.getByRole("textbox", { name: "Message" });
  const send = page.getByRole("button", { name: "Send message" });
  await field.pressSequentially("The first one");
  await (isMobile ? send.tap() : send.click());
  await expect(page.getByText("The first one")).toBeVisible();
  await expect(field).toHaveValue("");
  await expect(field).toBeFocused();
  await page.keyboard.type("The second one");
  await expect(send).toBeEnabled();
  await page.keyboard.press("Tab");
  await expect(send).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByText("The second one")).toBeVisible();
  await expect(field).toBeFocused();
});

test("the field gets higher line by line, up to five, and moves nobody who reads", async ({
  open,
  rows,
}) => {
  const id = await rows.chat("A long talk", { user: "Read" });
  const lines = Array.from({ length: 40 }, (_, index) => `Line ${String(index + 1)}`);
  await rows.messages(id, "moderator", lines);
  const page = await open("user", `/chats/${id}`);
  const field = page.getByRole("textbox", { name: "Message" });
  const send = page.getByRole("button", { name: "Send message" });
  const placeOf = async (what: Locator): Promise<{ high: number; end: number }> => {
    const { y, height } = (await what.boundingBox()) ?? { y: 0, height: 0 };
    return { high: height, end: y + height };
  };
  const { high, end } = await placeOf(field);
  expect(await placeOf(send)).toEqual({ high, end });
  const read = page.getByText("Line 10", { exact: true });
  await read.scrollIntoViewIfNeeded();
  await staysPut(read, async () => {
    await field.fill("One\nTwo\nThree");
    await expect.poll(async () => (await placeOf(field)).high).toBeGreaterThan(high + 30);
  });
  const three = await placeOf(field);
  await field.fill(lines.slice(0, 5).join("\n"));
  await expect.poll(async () => (await placeOf(field)).high).toBeGreaterThan(three.high + 30);
  const five = await placeOf(field);
  await field.fill(lines.join("\n"));
  await expect(field).toHaveValue(lines.join("\n"));
  expect(await placeOf(field)).toEqual(five);
  // Both of them end where they did before
  expect(five.end).toBe(end);
  expect(await placeOf(send)).toEqual({ high, end });
});

test("whoever loads older messages goes on reading, however long the server takes", async ({
  open,
  rows,
}) => {
  const id = await rows.chat("A long talk", { user: "Read" });
  // More than two pages, so the button is there again after the first answer
  const lines = Array.from({ length: 130 }, (_, index) => `Line ${String(index + 1)}`);
  await rows.messages(id, "moderator", lines);
  const page = await open("user", "/nowhere");
  const { letGo } = await holdAnswers(page, '"cursor"');
  await page.goto(addressOf(`/chats/${id}`));
  const line = (number: number): Locator =>
    page.getByText(`Line ${String(number)}`, { exact: true });
  const older = page.getByRole("button", { name: "Load older messages" });
  await expect(line(130)).toBeInViewport();
  await older.scrollIntoViewIfNeeded();
  await staysPut(line(81), async () => {
    await older.click();
    await expect(older).toBeDisabled();
    letGo();
    await expect(line(31)).toBeAttached();
  });
});

test("what I had begun to write is still there when I come back", async ({ demo, open }) => {
  const page = await open("user", `/chats/${demo.chatId}`);
  const field = page.getByRole("textbox", { name: "Message" });
  await field.fill("On Saturday I");
  // Whoever wants a new line isn't done yet
  await field.press("Shift+Enter");
  await field.pressSequentially("can");
  await expect(field).toHaveValue("On Saturday I\ncan");
  await menu(page, "Chats");
  await expect(page.getByRole("heading", { name: "Your Chats" })).toBeVisible();
  await main(page).getByRole("link", { name: "Welcome 👋" }).click();
  await expect(field).toHaveValue("On Saturday I\ncan");
  await say(page, "On Sunday, too");
  await expect(page.getByText("On Sunday, too")).toBeVisible();
  await expect(field).toHaveValue("");
});

test("what the server didn't take is still there when I come back, and goes on from there", async ({
  api,
  demo,
  open,
}) => {
  const page = await open("user", `/chats/${demo.chatId}`);
  await expect(page.getByText(SEEDED)).toBeVisible();
  api.refuseNext("postMessage");
  await say(page, "Will it arrive?");
  const sorry = page.getByText("Not sent: Something went wrong. Try again.");
  await expect(sorry).toBeVisible();
  await menu(page, "Chats");
  await expect(page.getByRole("heading", { name: "Your Chats" })).toBeVisible();
  await main(page).getByRole("link", { name: "Welcome 👋" }).click();
  await expect(sorry).toBeVisible();
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(sorry).toBeHidden();
  await expect(page.getByText("Will it arrive?")).toHaveCount(1);
});

test("a chat that I open twice is gone when I leave it", async ({ api, demo, open }) => {
  const page = await open("user", `/chats/${demo.chatId}`);
  await expect(page.getByText(SEEDED)).toBeVisible();
  await menu(page, "Welcome 👋");
  await expect(page.getByText(SEEDED)).toBeVisible();
  await menu(page, "Chats");
  await expect(page.getByRole("heading", { name: "Your Chats" })).toBeVisible();
  // The list has heard of the second name, so whoever still held the chat would know the first one
  for (const title of ["Release day", "Release week"]) {
    await api.as(demo.adminId).chatService.updateTitle({ id: demo.chatId, title });
    await expect(main(page).getByRole("link", { name: title })).toBeVisible();
  }
  await expect(page).toHaveTitle("Your Chats");
  await expect(page.getByRole("heading", { name: "Release" })).toBeHidden();
});

test("whoever writes several messages in a row is named once, at the first one that is there", async ({
  api,
  demo,
  open,
  rows,
}) => {
  const chatId = await rows.chat("Weekend", { admin: "Admin", moderator: "Read", user: "Read" });
  const { messageService } = api.as(demo.moderatorId);
  const first = crypto.randomUUID();
  await messageService.postMessage({ id: first, chatId, text: "The lamps are here" });
  await messageService.postMessage({ chatId, text: "And the cable" });
  await api.as(demo.adminId).messageService.postMessage({ chatId, text: "Great" });
  const page = await open("user", `/chats/${chatId}`);
  const [lamps, cable, great] = ["The lamps are here", "And the cable", "Great"].map((words) =>
    page.getByText(words, { exact: true }),
  );
  const [moderator, admin] = ["Demo Moderator", "Demo Admin"].map((name) =>
    main(page).getByText(name),
  );
  await expect(great).toBeVisible();
  // `getByText` finds one of each, or it fails
  const inOrder = async (...all: readonly Locator[]): Promise<void> => {
    const tops: number[] = [];
    for (const one of all) tops.push(await topOf(one));
    expect(tops).toEqual([...tops].sort((one, other) => one - other));
  };
  await inOrder(moderator, lamps, cable, admin, great);
  await messageService.deleteMessage({ id: first });
  await expect(lamps).toBeHidden();
  await inOrder(moderator, cable, admin, great);
});

/** The oldest is line 1. They come one a minute, so by the same person they're all one run. */
const lines = (count: number): string[] =>
  Array.from({ length: count }, (_, k) => `Line ${String(k + 1)}`);

test("what I read stays where it is when another message says who has written it", async ({
  api,
  demo,
  open,
  rows,
}) => {
  const chatId = await rows.chat("Weekend", { admin: "Admin", moderator: "Read", user: "Read" });
  await rows.messages(chatId, "moderator", lines(60));
  const { messageService } = api.as(demo.adminId);
  const first = crypto.randomUUID();
  await messageService.postMessage({ id: first, chatId, text: "The first of a run" });
  await messageService.postMessage({ chatId, text: "The second one" });
  await messageService.postMessage({ chatId, text: "The third one" });
  const page = await open("user", `/chats/${chatId}`);
  const text = (words: string): Locator => page.getByText(words, { exact: true });
  await expect(text("The third one")).toBeInViewport();
  await staysPut(text("The third one"), async () => {
    await messageService.deleteMessage({ id: first });
    await expect(text("The first of a run")).toBeHidden();
  });

  // The newest fifty begin with line 14, which goes on from line 13 as soon as that is there
  await expect(text("Line 14")).toBeAttached();
  await expect(text("Line 13")).toHaveCount(0);
  const older = page.getByRole("button", { name: "Load older messages" });
  await older.scrollIntoViewIfNeeded();
  await staysPut(text("Line 15"), async () => {
    await older.click();
    await expect(text("Line 1")).toBeAttached();
  });
});

test("whoever comes back has the chat at once, also far up, with the news in it", async ({
  api,
  demo,
  open,
  rows,
}) => {
  const chatId = await rows.chat("Weekend", { admin: "Admin", user: "Read" });
  await rows.messages(chatId, "admin", lines(130));
  const page = await open("user", `/chats/${chatId}`);
  const text = (words: string): Locator => page.getByText(words, { exact: true });
  const older = page.getByRole("button", { name: "Load older messages" });
  await expect(text("Line 130")).toBeInViewport();
  await older.scrollIntoViewIfNeeded();
  await older.click();
  await expect(text("Line 31")).toBeAttached();
  const read = text("Line 40");
  await read.scrollIntoViewIfNeeded();
  const before = await topOf(read);
  await menu(page, "Home");
  await expect(read).toBeHidden();
  await api.as(demo.adminId).messageService.postMessage({ chatId, text: "The news" });
  // Whoever asked for the messages again would only read that they didn't load
  const mend = api.failLists();
  await page.goBack();
  await expect(read).toBeInViewport();
  expect(Math.abs((await topOf(read)) - before)).toBeLessThan(1);
  await expect(text("The news")).toBeAttached();
  mend();
});

test("the newest stays in sight in a smaller window, and I come back to where I was", async ({
  api,
  demo,
  open,
  rows,
}) => {
  const id = await rows.chat("Weekend", { admin: "Admin", user: "Read" });
  await rows.messages(id, "admin", lines(45));
  const page = await open("user", `/chats/${id}`);
  const [newest, read] = ["Line 45", "Line 20"].map((words) =>
    page.getByText(words, { exact: true }),
  );
  await expect(newest).toBeInViewport();
  const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
  // As when the keyboard of a phone comes up
  await page.setViewportSize({ width, height: height - 300 });
  await expect(newest).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width, height });
  await expect(newest).toBeInViewport({ ratio: 1 });

  await read.scrollIntoViewIfNeeded();
  const before = await topOf(read);
  await menu(page, "Home");
  await expect(newest).toBeHidden();
  const text = "Written meanwhile";
  await api.as(demo.adminId).messageService.postMessage({ chatId: id, text });
  await page.goBack();
  await expect(page.getByText(text)).toBeAttached();
  await expect(read).toBeInViewport();
  expect(Math.abs((await topOf(read)) - before)).toBeLessThan(1);
});
