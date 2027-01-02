// What somebody sees of a page before anything has come from the server. The build writes it into the page's HTML
// (written.ts), and quickdraw-ui begins with the same (`start` in pages.ts), so it takes over what is there.
import type { Filled } from "@fitzzero/quickdraw-ui/draw";
import type { AnyPage, Shared } from "./pages";
import { NOTHING_YET } from "./frame";
import { HIGH } from "./windows";

/** All that is known by then: what the device remembers, such as the look that somebody has chosen. */
type Known = Pick<Shared, "look" | "awaited"> & Partial<Pick<Shared, "who">>;
interface First {
  /** What stands in the browser's tab. */
  readonly tab: string;
  /** Nothing, when another page stands in its place. */
  readonly filled: Filled | undefined;
}

const nothing = (): void => undefined;
/** In the HTML of `/chats/[chatId]`, that's what the chat is called in its address. */
const wordsIn = (path: string): object =>
  Object.fromEntries([...path.matchAll(/\[(.+?)\]/gu)].map(([all, name = ""]) => [name, all]));
export function firstOf(page: AnyPage, path: string, wide: number, known: Known): First {
  const here = { path, from: undefined, wide, isDark: false, goingTo: undefined };
  const puts = (): never => {
    throw new Error("Only a browser knows which look somebody wears");
  };
  const now = { ...NOTHING_YET, ...known, puts, high: HIGH, here, ...wordsIn(path) };
  const all = { ...page.start?.(now, undefined), ...now };
  const shown = page.show(all, nothing, nothing);
  return {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- all that its own code asks for is in there
    tab: typeof page.tab === "string" ? page.tab : page.tab(all as never),
    filled: "drawing" in shown ? shown : undefined,
  };
}
