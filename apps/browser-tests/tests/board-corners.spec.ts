// What stands around a drawing: our own things in the board's corners, and whoever knocks. Nothing
// of that lies over anything else.

import { standInARow } from "../board-steps.js";
import { expect, test } from "../fixtures.js";

test.skip(({ app }) => app.name !== "experimental", "only the experimental app has boards");

test("the title and Share stand in the corners, beside whoever is there", async ({
  api,
  demo,
  isMobile,
  open,
  rows,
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
  // with somebody more, a phone has no room for "Agents"
  await api.agentOf(demo.userId)("board_wait", { board });
  await expect(here.getByRole("button")).toHaveCount(3);
  await standInARow(page, ...corners, here, share, threads);
  await expect(agents).toBeVisible({ visible: !isMobile });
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
  // whoever presses "Close" would press on the card if that lay there
  for (const [name, role] of [
    ["Threads", "complementary"],
    ["Share", "dialog"],
    ["Agents", "dialog"],
  ] as const) {
    await host.getByRole("button", { name }).click();
    const panel = host.getByRole(role, { name, exact: true });
    await panel.getByRole("button", { name: "Close" }).click();
    await expect(panel).toBeHidden();
  }
  await host.getByRole("button", { name: "Only look" }).click();
  await expect(guest.getByText("Only to look at")).toBeVisible();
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
