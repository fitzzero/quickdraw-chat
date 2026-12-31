// The page with every input, against the real server: what each of them saves, what the server refuses, and what the
// other window sees of it.
import { testDb } from "@project/db/testing";
import { expect, it, onTestFinished, vi } from "vitest";
import { createTestUser } from "../../../api/src/__tests__/factories/user-factory";
import { agent } from "../../../api/src/__tests__/utils/app";
import { NO, app, between, calls, connect } from "./chat-fixture";
import { type Mine, watchMine } from "./inputs";
import { type Field, openPage } from "./page-fixture";
import { whyOf } from "../standard";

/** What one reads when the server has made a mistake. */
const BUSY = whyOf(new Error("Any"));

type Press = (() => void) | null;
interface Shown {
  readonly "How it stands": "saving" | "saved" | "waiting" | null;
  readonly Mine: "there" | "failed" | "loading" | readonly string[];
  readonly Name: Field;
  readonly About: Field;
  readonly Email: Field;
  readonly "One seat less": Press;
  readonly Seats: Field;
  readonly "One seat more": Press;
  readonly Size: {
    readonly value: string | null;
    readonly onChoose: ((size: string) => void) | null;
    readonly wrong?: string;
  };
  readonly Packed: {
    readonly on: boolean;
    readonly onToggle: ((on: boolean) => void) | null;
    readonly wrong?: string;
  };
  readonly From: Field;
  readonly Until: Field;
  readonly "Why not"?: string;
  readonly Save: Press;
  readonly "Take back": Press;
  readonly Lock: { readonly on: boolean; readonly onToggle: (on: boolean) => void };
  readonly Why?: string;
  readonly "Try again": () => void;
}
const isShown = (one: unknown): one is { readonly Main: Shown } =>
  typeof one === "object" && one !== null && "Main" in one;

const inputs = { path: "/inputs", load: () => import("./inputs-screen"), isShown };
/** What another window of the same person knows. */
function openOther(id: string): () => Mine {
  const connection = connect(id);
  let mine: Mine = { row: undefined, error: undefined };
  const { end } = watchMine(connection, (now) => {
    mine = now;
  });
  onTestFinished(end);
  connection.open();
  return () => mine;
}
/** Somebody has the page open in two windows, and all of it has come. */
async function twoWindows() {
  const { id } = await createTestUser({ name: "Ada" });
  const [page, other] = [await openPage(id, inputs), openOther(id)];
  await vi.waitFor(() => {
    expect(page.now().Mine).toBe("there");
    expect(other().row).toBeDefined();
  });
  return { id, ...page, other };
}
type Named = "Name" | "About" | "Email" | "Seats" | "From" | "Until";
/** Types into a field, and then presses Enter, goes elsewhere, or takes it back. */
function type(now: () => Shown, name: Named, words: string, then?: "onEnter" | "onLeave"): void {
  now()[name].onType?.(words);
  if (then !== undefined) now()[name][then]?.();
}
/** So often a page asks for this method from now on. */
function count(method: string) {
  const asked = vi.fn();
  between((one) => {
    if (calls(one, method)) asked();
    one.pass();
  });
  return asked;
}

it("saves each input by itself, and the other window has it, too", async () => {
  const { now, other } = await twoWindows();
  expect(now()).toMatchObject({ "How it stands": null, Name: { value: "Ada Moss" } });
  const typing = (name: Named, words: string, then: "onEnter" | "onLeave") => (): void => {
    type(now, name, words, then);
  };
  const steps: readonly (readonly [does: () => void, row: object])[] = [
    [typing("Name", "Ada L", "onEnter"), { name: "Ada L" }],
    [typing("About", "I draw.\nA lot.", "onLeave"), { description: "I draw.\nA lot." }],
    [typing("Email", "ada@example.com", "onLeave"), { email: "ada@example.com" }],
    // Whoever empties it has none
    [typing("Email", "", "onEnter"), { email: null }],
    [typing("Seats", "4", "onEnter"), { seats: 4 }],
    [() => now()["One seat more"]?.(), { seats: 5 }],
    [() => now()["One seat less"]?.(), { seats: 4 }],
    [() => now().Size.onChoose?.("m"), { size: "m" }],
    [() => now().Packed.onToggle?.(true), { isPacked: true }],
  ];
  for (const [does, row] of steps) {
    does();
    expect(now()["How it stands"]).toBe("saving");
    await vi.waitFor(() => {
      expect(other().row).toMatchObject(row);
      expect(now()["How it stands"]).toBe("saved");
    });
  }
});

it("saves a long text after a pause, while somebody is still in it", async () => {
  const { now, other } = await twoWindows();
  type(now, "About", "I draw");
  await vi.waitFor(() => {
    expect(other().row).toMatchObject({ description: "I draw" });
  });
});

it("says at its field what the server refuses, until the next letter", async () => {
  const { now, other } = await twoWindows();
  type(now, "Name", "Nobody", "onEnter");
  await vi.waitFor(() => {
    expect(now().Name).toMatchObject({
      ...{ value: "Nobody", wrong: "That can't be: somebody is there" },
    });
  });
  // What is right is saved meanwhile. But nobody reads that all of it is
  now().Packed.onToggle?.(true);
  await vi.waitFor(() => {
    expect(other().row).toMatchObject({ isPacked: true, name: "Ada Moss" });
    expect(now()["How it stands"]).toBeNull();
  });
  type(now, "Name", "Nobod");
  expect(now().Name.wrong).toBeUndefined();
  now().Name.onEscape?.();
  expect(now()).toMatchObject({ "How it stands": "saved", Name: { value: "Ada Moss" } });
});

it("goes back to nine seats when the server has no tenth one", async () => {
  const { now, other } = await twoWindows();
  type(now, "Seats", "9", "onEnter");
  await vi.waitFor(() => {
    expect(other().row).toMatchObject({ seats: 9 });
  });
  now()["One seat more"]?.();
  expect(now().Seats.value).toBe("10");
  await vi.waitFor(() => {
    expect(now().Seats).toMatchObject({ value: "9", wrong: "Nine at most" });
  });
  now()["One seat less"]?.();
  await vi.waitFor(() => {
    expect(other().row).toMatchObject({ seats: 8 });
    expect(now()).toMatchObject({
      "How it stands": "saved",
      Seats: { value: "8", wrong: undefined },
    });
  });
});

it("asks nobody about seats that are no number", async () => {
  const asked = count("update");
  const { now } = await twoWindows();
  type(now, "Seats", "two", "onEnter");
  expect(now().Seats).toMatchObject({ value: "two", wrong: "That's no number" });
  expect(now()).toMatchObject({ "One seat more": null, "One seat less": null });
  expect(asked).not.toHaveBeenCalled();
});

it("saves the two days together, and looks at them before the server does", async () => {
  const asked = count("update");
  const { now, other } = await twoWindows();
  expect(now()).toMatchObject({ Save: null, "Take back": null });
  type(now, "From", "2027-03-14");
  type(now, "Until", "2027-03-12");
  now().Save?.();
  expect(now()).toMatchObject({
    ...{ Until: { wrong: "That's before it begins" }, "How it stands": null },
  });
  expect(asked).not.toHaveBeenCalled();
  type(now, "Until", "2027-03-16");
  expect(now().Until.wrong).toBeUndefined();
  now().Save?.();
  await vi.waitFor(() => {
    expect(other().row).toMatchObject({ startDate: "2027-03-14", endDate: "2027-03-16" });
    expect(now()).toMatchObject({ "How it stands": "saved", Save: null, "Take back": null });
  });
  expect(asked).toHaveBeenCalledOnce();
  // The day that nobody has touched counts, too
  type(now, "From", "2027-03-20", "onEnter");
  expect(now().From.wrong).toBe("That's after it ends");
  now()["Take back"]?.();
  expect(now()).toMatchObject({ From: { value: "2027-03-14" }, "Take back": null });
  expect(asked).toHaveBeenCalledOnce();
});

it("says what the server has against a day, and what went wrong with both", async () => {
  const server = { isBusy: true };
  between((one) => {
    if (server.isBusy && calls(one, "update")) one.answer(NO("INTERNAL"));
    else one.pass();
  });
  const { now, other } = await twoWindows();
  type(now, "From", "12.3.2027");
  now().Save?.();
  await vi.waitFor(() => {
    expect(now()["Why not"]).toBe(BUSY);
  });
  server.isBusy = false;
  now().Save?.();
  await vi.waitFor(() => {
    expect(now()).toMatchObject({
      "Why not": undefined,
      From: { wrong: "Write it as 2027-03-12" },
    });
  });
  type(now, "From", "2027-03-12", "onEnter");
  await vi.waitFor(() => {
    expect(other().row).toMatchObject({ startDate: "2027-03-12", endDate: null });
  });
});

it("changes nothing for whoever may only read, and keeps what they had typed", async () => {
  const { now } = await twoWindows();
  type(now, "Name", "Ada L");
  type(now, "From", "2027-03-12");
  now().Lock.onToggle(true);
  const off = { onType: null, wrong: undefined };
  expect(now()).toMatchObject({
    ...{ Name: { ...off, value: "Ada Moss" }, About: off, Email: off, Seats: off },
    ...{ From: { ...off, value: "" }, Until: off, Save: null, "Take back": null },
    ...{ "One seat less": null, "One seat more": null },
    ...{ Size: { onChoose: null }, Packed: { onToggle: null } },
  });
  now().Lock.onToggle(false);
  expect(now()).toMatchObject({ Name: { value: "Ada L" }, From: { value: "2027-03-12" } });
});

it("takes nothing away from whoever types while the other window changes the same", async () => {
  const { id, now } = await twoWindows();
  type(now, "Name", "Ada L");
  const agents = app.as(agent(id)).inputsService;
  await agents.update({ id, name: "Ada B", seats: 7 });
  await vi.waitFor(() => {
    expect(now().Seats.value).toBe("7");
  });
  expect(now().Name.value).toBe("Ada L");
  now().Name.onEscape?.();
  expect(now().Name.value).toBe("Ada B");
});

it("sends a switch once that somebody turns ten times", async () => {
  const asked = count("update");
  const { now, other } = await twoWindows();
  for (let k = 0; k < 11; k++) now().Packed.onToggle?.(k % 2 === 0);
  expect(now().Packed.on).toBe(true);
  await vi.waitFor(() => {
    expect(other().row).toMatchObject({ isPacked: true });
    expect(now()["How it stands"]).toBe("saved");
  });
  expect(asked.mock.calls.length).toBeLessThanOrEqual(2);
});

it("keeps what somebody changes without a line, and sends it when that's back", async () => {
  const { now, other, connection } = await twoWindows();
  connection.close();
  now().Packed.onToggle?.(true);
  type(now, "Name", "Ada L", "onEnter");
  await vi.waitFor(() => {
    expect(now()).toMatchObject({
      ...{ "How it stands": "waiting", Name: { value: "Ada L" }, Packed: { on: true } },
    });
  });
  connection.open();
  await vi.waitFor(() => {
    expect(other().row).toMatchObject({ name: "Ada L", isPacked: true });
    expect(now()["How it stands"]).toBe("saved");
  });
});

it("sends what is typed when somebody goes to another page", async () => {
  const { now, other, close } = await twoWindows();
  type(now, "Name", "Ada L");
  close();
  await vi.waitFor(() => {
    expect(other().row).toMatchObject({ name: "Ada L" });
  });
});

it("asks for the row again when the server didn't give it, by hand or with a new line", async () => {
  const server = { isBusy: true };
  between((one) => {
    if (server.isBusy && calls(one, "open")) one.answer(NO("INTERNAL"));
    else one.pass();
  });
  const { id } = await createTestUser({ name: "Ada" });
  const { now, connection } = await openPage(id, inputs);
  const says = (what: object) =>
    vi.waitFor(() => {
      expect(now()).toMatchObject(what);
    });
  await says({ Mine: "failed", Why: BUSY });
  now()["Try again"]();
  await says({ Mine: "failed" });
  server.isBusy = false;
  connection.close();
  connection.open();
  await says({ Mine: "there", Name: { value: "Ada Moss" } });
});

it("makes a new row when somebody has deleted it", async () => {
  const asked = count("open");
  const { id, now } = await twoWindows();
  type(now, "Name", "Ada L", "onEnter");
  await vi.waitFor(() => {
    expect(now()["How it stands"]).toBe("saved");
  });
  // One for each window
  expect(asked).toHaveBeenCalledTimes(2);
  await testDb.inputs.delete({ where: { id } });
  await vi.waitFor(() => {
    expect(now().Mine).toBe("failed");
  });
  now()["Try again"]();
  await vi.waitFor(() => {
    expect(now()).toMatchObject({ Mine: "there", Name: { value: "Ada Moss" } });
  });
  expect(asked).toHaveBeenCalledTimes(3);
});
