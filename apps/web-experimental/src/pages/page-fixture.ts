// A page in its frame without a browser, against the real server: what a phone shows there, and all that somebody could
// press or type into. Whoever imports this has a server for as long as that file runs (chat-fixture.ts).
import { type Screen, type Setter, open } from "@fitzzero/quickdraw-ui/engine";
import { expect, onTestFinished, vi } from "vitest";
import { connect } from "./chat-fixture";
import { Frame } from "./frame";
import type { AnyPage, SharedNow } from "./pages";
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
/** A field, as code gives it. */
export interface Field {
  readonly value: string;
  readonly onType: ((typed: string) => void) | null;
  readonly onEnter?: () => void;
  readonly onEscape?: () => void;
  readonly onLeave?: () => void;
  readonly wrong?: string;
}
/** What is only true on one page, its own code knows, and nobody else. */
interface Tried {
  start?(now: object, before: undefined): object;
  follow?(set: Setter<object>, now: object): () => void;
  show(now: object, set: Setter<object>, step: () => void): ReturnType<AnyPage["show"]>;
}
interface Opening<Main> {
  readonly path: string;
  readonly load: () => Promise<{ readonly default: AnyPage }>;
  /** So the compiler knows what stands in the page's main part. */
  readonly isShown: (one: unknown) => one is { readonly Main: Main };
  /** Is told of whatever the page shows from then on. */
  readonly hear?: (now: Main) => void;
}
/** Somebody opens this page. `now` is what stands there right now. */
export async function openPage<Main>(id: string, { path, load, isShown, hear }: Opening<Main>) {
  vi.stubGlobal("API_URL", "");
  const { connection, frame } = await frameOf(id);
  // The page takes both from there
  vi.resetModules();
  vi.doMock("./pages", () => ({ connection, frame }));
  const { default: code }: { readonly default: object } = await load();
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- it gets its own state back, and what all pages share
  const page = code as Tried;
  // A page is a screen that also hears of what all pages share
  const here = { path, from: undefined, wide: 0, isDark: false, goingTo: undefined };
  // Only a browser asks how it looks
  const puts = (): never => {
    throw new Error("Nobody sees it here");
  };
  const around = (): SharedNow => ({ ...frame.now, here, puts, high: HIGH });
  const screen: Screen<object> = {
    start: () => ({ ...around(), ...page.start?.(around(), undefined) }),
    follow: (set) => {
      const hearsFrame = frame.follow(() => {
        set(around);
      });
      const ends = [hearsFrame, page.follow?.(set, around())];
      return () => {
        for (const end of ends) end?.();
      };
    },
    show: (its, set) => {
      const shown = page.show(its, set, () => undefined);
      if (!("drawing" in shown)) throw new Error("Another page stands there");
      return shown;
    },
  };
  const now = (): Main => {
    const { values } = opened.show();
    if (!isShown(values)) throw new Error("It isn't the page for a phone");
    return values.Main;
  };
  const opened = open(screen, () => {
    hear?.(now());
  });
  onTestFinished(opened.close);
  return { now, connection, frame, close: opened.close };
}
