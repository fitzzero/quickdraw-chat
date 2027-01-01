// The page about oneself, against the real server: another name, and what becomes of it when the answer
// comes late.
import { expect, it, vi } from "vitest";
import { createTestUser } from "../../../api/src/__tests__/factories/user-factory";
import { user } from "../../../api/src/__tests__/utils/app";
import { NO, app, between, calls } from "./chat-fixture";
import { type Field, openPage } from "./page-fixture";
import { whyOf } from "../standard";

interface Shown {
  readonly Beside: string;
  readonly "My name"?: string;
  readonly Edit: { readonly onPress: () => void };
  readonly "New name": Field;
  readonly Save: (() => void) | null;
}
const isShown = (one: unknown): one is { readonly Main: Shown } =>
  typeof one === "object" && one !== null && "Main" in one;
const open = (id: string, hear?: (now: Shown) => void) =>
  openPage(id, { path: "/profile", load: () => import("./profile-screen"), isShown, hear });
/** Somebody presses the pencil and types this. */
function type(now: () => Shown, name: string): void {
  now().Edit.onPress();
  now()["New name"].onType?.(name);
}
/** The server gets no new name before somebody lets it go there. */
function hold() {
  const held: (() => void)[] = [];
  between((asked) => {
    if (calls(asked, "updateUser")) held.push(asked.pass);
    else asked.pass();
  });
  return held;
}

it("shows a new name everywhere, and nobody sees the old one again when the field has gone", async () => {
  const ada = await createTestUser({ name: "Ada" });
  const all: Shown[] = [];
  const { now, frame } = await open(ada.id, (shown) => {
    all.push(shown);
  });
  type(now, " Ada L ");
  now()["New name"].onEnter?.();
  await vi.waitFor(() => {
    expect(frame.now).toMatchObject({ who: { name: "Ada L" } });
    expect(now().Beside).toBe("seen");
  });
  const seen = all.filter(({ Beside }) => Beside === "seen").map((shown) => shown["My name"]);
  expect(new Set(seen)).toEqual(new Set(["Ada L"]));
  // Somebody gives me the old one again, here or elsewhere
  await app.as(user(ada.id)).userService.updateUser({ id: ada.id, data: { name: "Ada" } });
  await vi.waitFor(() => {
    expect(now()["My name"]).toBe("Ada");
  });
});

it("says that somebody else has the name, until the next letter", async () => {
  const [ada] = [await createTestUser({ name: "Ada" }), await createTestUser({ name: "Ben" })];
  const { now } = await open(ada.id);
  expect(now()).toMatchObject({ Beside: "seen", "My name": "Ada" });
  now().Edit.onPress();
  expect(now()).toMatchObject({ Beside: "editing", "New name": { value: "Ada" } });
  now()["New name"].onType?.("Ben ");
  now()["New name"].onEnter?.();
  expect(now().Save).toBeNull();
  await vi.waitFor(() => {
    expect(now()["New name"].wrong).toBe("That name is already taken");
  });
  now()["New name"].onType?.("Benn");
  expect(now()).toMatchObject({ Beside: "editing", "New name": { wrong: undefined } });
  now().Save?.();
  await vi.waitFor(() => {
    expect(now()).toMatchObject({ Beside: "seen", "My name": "Benn" });
  });
});

it.each([
  ["taken", "That name is already taken"],
  ["refused", whyOf(new Error("Any"))],
])("shows a new name at once, and the old one again when it's %s", async (what, words) => {
  const [ada] = [await createTestUser({ name: "Ada" }), await createTestUser({ name: "Ben" })];
  const held: (() => void)[] = [];
  between((asked) => {
    const answers = (): void => {
      asked.answer(NO("INTERNAL"));
    };
    if (calls(asked, "updateUser")) held.push(what === "taken" ? asked.pass : answers);
    else asked.pass();
  });
  const { now, frame } = await open(ada.id);
  type(now, "Ben");
  now().Save?.();
  await vi.waitFor(() => {
    expect(frame.now).toMatchObject({ who: { name: "Ben" } });
    expect(held).toHaveLength(1);
  });
  held[0]?.();
  await vi.waitFor(() => {
    expect(now()["New name"]).toMatchObject({ value: "Ben", wrong: words });
  });
  expect(frame.now).toMatchObject({ who: { name: "Ada" } });
});

it("asks nobody when the name is the same", async () => {
  const ada = await createTestUser({ name: "Ada" });
  const held = hold();
  const { now } = await open(ada.id);
  now().Edit.onPress();
  now().Save?.();
  expect(now().Beside).toBe("seen");
  type(now, "Ada L");
  now()["New name"].onType?.("Ada");
  now()["New name"].onEnter?.();
  expect(now().Beside).toBe("seen");
  expect(held).toEqual([]);
});

it("has the newest name in the field until somebody types, and keeps what they have typed after that", async () => {
  const ada = await createTestUser({ name: "Ada" });
  const { now } = await open(ada.id);
  const elsewhere = (name: string): Promise<unknown> =>
    app.as(user(ada.id)).userService.updateUser({ id: ada.id, data: { name } });
  now().Edit.onPress();
  await elsewhere("Ada B");
  await vi.waitFor(() => {
    expect(now()["New name"].value).toBe("Ada B");
  });
  now()["New name"].onType?.("Ada L");
  await elsewhere("Ada C");
  await vi.waitFor(() => {
    expect(now()["My name"]).toBe("Ada C");
  });
  expect(now()["New name"].value).toBe("Ada L");
  now().Save?.();
  await vi.waitFor(() => {
    expect(now()).toMatchObject({ Beside: "seen", "My name": "Ada L" });
  });
});

it("takes no name that has nothing in it, and says so without the server when one can see that", async () => {
  const ada = await createTestUser({ name: "Ada" });
  const held = hold();
  const { now, frame } = await open(ada.id);
  const isRefused = (name: string): Promise<void> =>
    vi.waitFor(() => {
      expect(now()).toMatchObject({
        ...{ Beside: "editing", "New name": { value: name, wrong: "Give yourself a name" } },
      });
    });
  for (const nothing of ["", "   "]) {
    type(now, nothing);
    now()["New name"].onEnter?.();
    await isRefused(nothing);
    now()["New name"].onEscape?.();
    expect(now()).toMatchObject({ Beside: "seen", "My name": "Ada" });
  }
  expect(held).toEqual([]);
  // Nobody sees this sign, and only the server knows that. It says the same
  type(now, "\u200B");
  now().Save?.();
  await vi.waitFor(() => {
    expect(held).toHaveLength(1);
  });
  held[0]?.();
  await isRefused("\u200B");
  expect(frame.now).toMatchObject({ who: { name: "Ada" } });
});

it("lets a late answer change nothing that somebody has typed since", async () => {
  const [ada] = [await createTestUser({ name: "Ada" }), await createTestUser({ name: "Ben" })];
  const held = hold();
  const { now } = await open(ada.id);
  const saves = async (name: string): Promise<void> => {
    type(now, name);
    now().Save?.();
    await vi.waitFor(() => {
      expect(held).toHaveLength(1);
    });
  };
  await saves("Ben");
  now()["New name"].onType?.("Bea");
  held.pop()?.();
  await vi.waitFor(() => {
    expect(now().Save).not.toBeNull();
  });
  expect(now()["New name"]).toMatchObject({ value: "Bea", wrong: undefined });

  now()["New name"].onEscape?.();
  await saves("Ada L");
  now()["New name"].onType?.("Ada Love");
  held.pop()?.();
  await vi.waitFor(() => {
    expect(now()["My name"]).toBe("Ada L");
  });
  expect(now()).toMatchObject({ Beside: "editing", "New name": { value: "Ada Love" } });
});

it("still has what somebody has typed once they have signed in again, and saves it", async () => {
  const ada = await createTestUser({ name: "Ada" });
  const { now, connection, frame } = await open(ada.id);
  type(now, "Ada L");
  app.server.access.disconnectUser(ada.id);
  await vi.waitFor(() => {
    expect(frame.now).toMatchObject({ who: "nobody" });
  });
  connection.close();
  connection.open();
  await vi.waitFor(() => {
    expect(frame.now).toMatchObject({ who: { name: "Ada" } });
  });
  expect(now()).toMatchObject({ Beside: "editing", "New name": { value: "Ada L" } });
  now().Save?.();
  await vi.waitFor(() => {
    expect(now()).toMatchObject({ Beside: "seen", "My name": "Ada L" });
  });
  const saved = await app.as(user(ada.id)).userService.getMe({});
  expect(saved).toMatchObject({ name: "Ada L" });
});
