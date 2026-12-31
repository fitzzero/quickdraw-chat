// The page with every input, where each of them holds a real value on the server. Only the quickdraw-ui app has it.

import type { Locator, Page } from "playwright/test";
import { addressOf, expect, test } from "../fixtures.js";
import { holdAnswers, leave } from "../pages-steps.js";
import { staysPut } from "../steps.js";

test.skip(({ app }) => app.name !== "quickdraw-ui", "only the quickdraw-ui app has this page");

const field = (page: Page, name: string): Locator =>
  page.getByRole("textbox", { name, exact: true });
const button = (page: Page, name: string): Locator =>
  page.getByRole("button", { name, exact: true });
const packed = (page: Page): Locator => page.getByRole("switch", { name: "I have packed" });
const size = (page: Page): Locator => page.getByRole("combobox", { name: "Shirt size" });
const chosen = (page: Page): Locator => size(page).getByRole("option", { selected: true });
const says = (page: Page, words: string): Promise<void> =>
  expect(page.getByText(words, { exact: true })).toBeVisible();
/** So a page asks the server to save something. */
const UPDATE = '"m":"update"';
/** One reads it at the field, and whoever can't see that hears it after the field's name. */
async function isWrong(what: Locator, words: string): Promise<void> {
  await expect(what).toHaveAccessibleDescription(words);
  await expect(what).toHaveAttribute("aria-invalid", "true");
  await says(what.page(), words);
}
/** Types over what is there, and presses Enter. */
async function type(page: Page, name: string, words: string): Promise<void> {
  await field(page, name).fill(words);
  await field(page, name).press("Enter");
}

test("each input saves by itself, and has the same after the page has loaded again", async ({
  api,
  demo,
  open,
}) => {
  const page = await open("user", "/inputs");
  await type(page, "Your name", "Ada L");
  await field(page, "About you").fill("I draw.\nA lot.");
  await type(page, "E-mail address, optional", "ada@example.com");
  await type(page, "Seats", "4");
  await button(page, "One seat more").click();
  await expect(field(page, "Seats")).toHaveValue("5");
  await button(page, "One seat less").click();
  await size(page).selectOption({ label: "Medium" });
  await packed(page).click();
  await field(page, "From").fill("2027-03-12");
  await field(page, "Until").fill("2027-03-14");
  // These two wait for their button. Whatever else there is doesn't
  const row = () => api.as(demo.userId).inputsService.open({});
  await expect.poll(row).toMatchObject({
    ...{ name: "Ada L", description: "I draw.\nA lot.", email: "ada@example.com", seats: 4 },
    ...{ size: "m", isPacked: true, startDate: null, endDate: null },
  });
  await button(page, "Save").click();
  await says(page, "Saved");
  expect(await row()).toMatchObject({ startDate: "2027-03-12", endDate: "2027-03-14" });

  await page.reload();
  for (const [name, value] of [
    ["Your name", "Ada L"],
    ["About you", "I draw.\nA lot."],
    ["E-mail address, optional", "ada@example.com"],
    ["Seats", "4"],
    ["From", "2027-03-12"],
    ["Until", "2027-03-14"],
  ] as const) {
    await expect(field(page, name)).toHaveValue(value);
  }
  await expect(chosen(page)).toHaveText("Medium");
  await expect(packed(page)).toBeChecked();
});

test("a field says what is wrong with it, until the next letter", async ({ api, demo, open }) => {
  const { inputsService } = api.as(demo.userId);
  await inputsService.open({});
  await inputsService.update({ id: demo.userId, seats: 9 });
  const page = await open("user", "/inputs");
  const [name, seats] = [field(page, "Your name"), field(page, "Seats")];
  await type(page, "Your name", "Nobody");
  await isWrong(name, "That can't be: somebody is there");
  await name.press("End");
  await page.keyboard.type("y");
  await expect(name).toHaveValue("Nobodyy");
  await expect(name).not.toHaveAttribute("aria-invalid", "true");
  await expect(page.getByText("That can't be: somebody is there")).toBeHidden();

  await expect(seats).toHaveValue("9");
  await button(page, "One seat more").click();
  await isWrong(seats, "Nine at most");
  await expect(seats).toHaveValue("9");
});

test("two days in the wrong order say so, and one can take them back", async ({ open }) => {
  const page = await open("user", "/inputs");
  const until = field(page, "Until");
  await expect(button(page, "Save")).toBeDisabled();
  await field(page, "From").fill("2027-03-14");
  await until.fill("2027-03-12");
  await button(page, "Save").click();
  await isWrong(until, "That's before it begins");
  await button(page, "Take back").click();
  await expect(until).toHaveValue("");
  await expect(until).not.toHaveAttribute("aria-invalid", "true");
});

test("the other window has it at once, and takes nothing away from whoever types there", async ({
  open,
}) => {
  const [one, other] = [await open("user", "/inputs"), await open("user", "/inputs")];
  const theirs = field(other, "Your name");
  await expect(theirs).toHaveValue("Ada Moss");
  await staysPut(theirs, async () => {
    await packed(one).click();
    await expect(packed(other)).toBeChecked();
    await size(one).selectOption({ label: "Large" });
    await expect(chosen(other)).toHaveText("Large");
    await button(one, "One seat more").click();
    await expect(field(other, "Seats")).toHaveValue("3");
  });
  await theirs.fill("Ada B");
  await type(one, "Your name", "Ada L");
  await says(one, "Saved");
  // Whatever comes after it has brought the name along
  await packed(one).click();
  await expect(packed(other)).not.toBeChecked();
  await expect(theirs).toHaveValue("Ada B");
  await theirs.press("Escape");
  await expect(theirs).toHaveValue("Ada L");
});

test("a switch that somebody turns again and again is sent twice at most", async ({ open }) => {
  const [page, other] = [await open("user", "/inputs"), await open("user", "/inputs")];
  await expect(packed(other)).not.toBeChecked();
  await leave(page);
  const sent: string[] = [];
  page.on("websocket", (socket) => {
    socket.on("framesent", ({ payload }) => {
      if (payload.toString().includes(UPDATE)) sent.push(payload.toString());
    });
  });
  await page.goto(addressOf("/inputs"));
  await expect(packed(page)).toBeEnabled();
  // Eleven times, one with each picture: far less than a second, however long a test takes for a click
  // oxlint-disable-next-line project/by-role-and-name -- it presses what it has found by its name
  await packed(page).evaluate(async (one) => {
    if (!(one instanceof HTMLElement)) throw new Error("Nobody can press it");
    for (let k = 0; k < 11; k += 1) {
      one.click();
      await new Promise(requestAnimationFrame);
    }
  });
  await expect(packed(page)).toBeChecked();
  await says(page, "Saved");
  await expect(packed(other)).toBeChecked();
  expect(sent.length, "calls for eleven presses").toBeLessThanOrEqual(2);
  expect(sent.length).toBeGreaterThan(0);
});

test("without a connection it waits, says so, and is sent once that's back", async ({
  api,
  demo,
  open,
}) => {
  const page = await open("user", "/inputs");
  await expect(packed(page)).toBeEnabled();
  await api.stop();
  await packed(page).click();
  await type(page, "Your name", "Ada L");
  await says(page, "No connection. What you change waits here.");
  await expect(packed(page)).toBeChecked();
  await expect(field(page, "Your name")).toHaveValue("Ada L");
  await api.start();
  await says(page, "Saved");
  const row = await api.as(demo.userId).inputsService.open({});
  expect(row).toMatchObject({ name: "Ada L", isPacked: true });
});

test("one sees a change at once, and that it's on its way", async ({ open }) => {
  const page = await open("user", "/inputs");
  await leave(page);
  const { letGo } = await holdAnswers(page, UPDATE);
  await page.goto(addressOf("/inputs"));
  await packed(page).click();
  await expect(packed(page)).toBeChecked();
  await says(page, "Saving…");
  letGo();
  await says(page, "Saved");
});

test("whoever may only read sees each value, and can change none", async ({ open }) => {
  const page = await open("user", "/inputs");
  await expect(field(page, "Your name")).toBeEditable();
  await page.getByRole("switch", { name: "Nobody may change them" }).click();
  await expect(field(page, "Your name")).toHaveValue("Ada Moss");
  for (const name of ["Your name", "About you", "E-mail address, optional", "Seats", "From"]) {
    await expect(field(page, name)).not.toBeEditable();
  }
  for (const one of [size(page), packed(page), button(page, "One seat more")]) {
    await expect(one).toBeDisabled();
  }
});
