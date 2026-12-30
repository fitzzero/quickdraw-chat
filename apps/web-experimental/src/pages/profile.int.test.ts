// The page about oneself, against the real server: another name, and what becomes of it when the answer
// comes late.
import { type Screen, open } from "@fitzzero/quickdraw-ui/engine";
import { expect, it, onTestFinished, vi } from "vitest";
import { createTestUser } from "../../../api/src/__tests__/factories/user-factory";
import { NO, between, calls, connect } from "./chat-fixture";
import { Frame } from "./frame";
import { rename } from "./me";
import { HIGH } from "./windows";

/** Somebody's frame, once it knows what they're called. */
async function frameOf(id: string) {
  const connection = connect(id);
  const frame = new Frame(connection);
  connection.open();
  await vi.waitFor(() => {
    expect(frame.now).toMatchObject({ who: { id } });
  });
  return { connection, frame };
}
/** Whatever somebody could press or type into, and what one reads. */
interface Shown {
  readonly Main: {
    readonly Beside: string;
    readonly "My name"?: string;
    readonly Edit: { readonly onPress: () => void };
    readonly "New name": {
      readonly value: string;
      readonly onType: (typed: string) => void;
      readonly onEnter: () => void;
      readonly onEscape: () => void;
    };
    readonly "Why not"?: string;
    readonly Save: (() => void) | null;
  };
}
const isShown = (one: unknown): one is Shown =>
  typeof one === "object" && one !== null && "Main" in one;
/** The page itself, without a browser. `hear` is told of whatever it shows from then on. */
async function openPage(id: string, hear: (now: Shown["Main"]) => void = () => undefined) {
  vi.stubGlobal("API_URL", "");
  const { connection, frame } = await frameOf(id);
  // The page takes both from there
  vi.resetModules();
  vi.doMock("./pages", () => ({ connection, frame }));
  const { default: page } = await import("./profile-screen");
  // A page is a screen that also hears of what all pages share
  const here = { path: "/profile", from: undefined, wide: 0, goingTo: undefined };
  // Only a browser asks how it looks
  const puts = (): never => {
    throw new Error("Nobody sees it here");
  };
  const around = () => ({ ...frame.now, here, puts, high: HIGH });
  const screen: Screen<ReturnType<typeof around> & ReturnType<typeof page.start>> = {
    start: () => ({ ...around(), ...page.start(around(), undefined) }),
    follow: (set) =>
      frame.follow(() => {
        set(around);
        page.follow?.(set, around());
      }),
    show: (its, set) => {
      const shown = page.show(its, set, () => undefined);
      if (!("drawing" in shown)) throw new Error("Another page stands there");
      return shown;
    },
  };
  const now = (): Shown["Main"] => {
    const { values } = opened.show();
    if (!isShown(values)) throw new Error("It isn't the page for a phone");
    return values.Main;
  };
  const opened = open(screen, () => {
    hear(now());
  });
  onTestFinished(opened.close);
  return now;
}

it("shows a new name everywhere, and nobody sees the old one again when the field has gone", async () => {
  const ada = await createTestUser({ name: "Ada" });
  const { frame, connection } = await frameOf(ada.id);
  const all: Partial<Shown["Main"]>[] = [];
  const page = await openPage(ada.id, (now) => {
    all.push(now);
  });
  page().Edit.onPress();
  page()["New name"].onType(" Ada L ");
  page()["New name"].onEnter();
  await vi.waitFor(() => {
    expect(frame.now).toMatchObject({ who: { name: "Ada L" } });
    expect(page().Beside).toBe("seen");
  });
  const seen = all.filter(({ Beside }) => Beside === "seen").map((now) => now["My name"]);
  expect(new Set(seen)).toEqual(new Set(["Ada L"]));
  // Somebody gives me the old one again, here or elsewhere
  await rename(connection, ada.id, "Ada");
  await vi.waitFor(() => {
    expect(page()["My name"]).toBe("Ada");
  });
});

it("says that somebody else has the name, until the next letter", async () => {
  const [ada] = [await createTestUser({ name: "Ada" }), await createTestUser({ name: "Ben" })];
  const page = await openPage(ada.id);
  expect(page()).toMatchObject({ Beside: "seen", "My name": "Ada" });
  page().Edit.onPress();
  expect(page()).toMatchObject({ Beside: "editing", "New name": { value: "Ada" } });
  page()["New name"].onType("Ben ");
  page()["New name"].onEnter();
  expect(page().Save).toBeNull();
  await vi.waitFor(() => {
    expect(page()["Why not"]).toBe("That name is already taken");
  });
  page()["New name"].onType("Benn");
  expect(page()).toMatchObject({ Beside: "editing", "Why not": undefined });
  page().Save?.();
  await vi.waitFor(() => {
    expect(page()).toMatchObject({ Beside: "seen", "My name": "Benn" });
  });
});

it.each(["taken", "refused"] as const)(
  "shows a new name at once, and the old one again when it's %s",
  async (what) => {
    const [ada] = [await createTestUser({ name: "Ada" }), await createTestUser({ name: "Ben" })];
    const held: (() => void)[] = [];
    between((asked) => {
      if (!calls(asked, "updateUser")) asked.pass();
      else if (what === "taken") held.push(asked.pass);
      else {
        held.push(() => {
          asked.answer(NO("INTERNAL"));
        });
      }
    });
    const { frame, connection } = await frameOf(ada.id);
    const answer = rename(connection, ada.id, "Ben");
    await vi.waitFor(() => {
      expect(frame.now).toMatchObject({ who: { name: "Ben" } });
      expect(held).toHaveLength(1);
    });
    held[0]?.();
    if (what === "taken") expect(await answer).toBe("taken");
    else await expect(answer).rejects.toMatchObject({ code: "INTERNAL" });
    expect(frame.now).toMatchObject({ who: { name: "Ada" } });
  },
);

it("asks nobody when the name is the same, or none", async () => {
  const ada = await createTestUser({ name: "Ada" });
  const asked = vi.fn();
  between((one) => {
    if (calls(one, "updateUser")) asked();
    one.pass();
  });
  const page = await openPage(ada.id);
  for (const typed of ["Ada ", "   "]) {
    page().Edit.onPress();
    page()["New name"].onType(typed);
    page()["New name"].onEnter();
    expect(page().Beside).toBe("seen");
  }
  expect(asked).not.toHaveBeenCalled();
  page().Edit.onPress();
  page()["New name"].onType("Ada L");
  page()["New name"].onEnter();
  await vi.waitFor(() => {
    expect(asked).toHaveBeenCalledOnce();
  });
});

it("lets a late answer change nothing that somebody has typed since", async () => {
  const [ada] = [await createTestUser({ name: "Ada" }), await createTestUser({ name: "Ben" })];
  const held: (() => void)[] = [];
  between((asked) => {
    if (calls(asked, "updateUser")) held.push(asked.pass);
    else asked.pass();
  });
  const page = await openPage(ada.id);
  const saves = async (name: string): Promise<void> => {
    page().Edit.onPress();
    page()["New name"].onType(name);
    page().Save?.();
    await vi.waitFor(() => {
      expect(held).toHaveLength(1);
    });
  };
  await saves("Ben");
  page()["New name"].onType("Bea");
  held.pop()?.();
  await vi.waitFor(() => {
    expect(page().Save).not.toBeNull();
  });
  expect(page()).toMatchObject({ "New name": { value: "Bea" }, "Why not": undefined });

  page()["New name"].onEscape();
  await saves("Ada L");
  page()["New name"].onType("Ada Love");
  held.pop()?.();
  await vi.waitFor(() => {
    expect(page()["My name"]).toBe("Ada L");
  });
  expect(page()).toMatchObject({ Beside: "editing", "New name": { value: "Ada Love" } });
});
