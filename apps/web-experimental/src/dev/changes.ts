// While one develops, scripts/dev.ts puts this into the HTML of every page. It hears of each change in the code, and brings
// it to the page. It knows no page, so it also does that when the page's own code has a mistake and doesn't run.
import { DEV } from "../ours";

/** Code that a page only loads when somebody needs it, such as a page or a look. */
export interface Late {
  readonly address: string;
  /** Stays the same when only a drawing or a look is another one. */
  readonly code: string;
}
/** What scripts/dev.ts has made, for one document. */
export interface Made {
  /** Whatever changes, this does. */
  readonly id: string;
  /** The files that somebody has saved for this. */
  readonly saved: string;
  readonly document: string;
  /** What the document can't begin without. When that is another one, it has to load anew. */
  readonly root: string;
  /** By the file that it begins with. */
  readonly late: Readonly<Record<string, Late>>;
  /** Why there's nothing new, in one line. */
  readonly mistake?: string;
}

/** The files that a page has loaded late and that are others now: all of their code, or only what they look like. */
export type Change = ReadonlyMap<string, "code" | "looks">;
/** What a page can do itself. Without that, it loads anew. */
export interface Dev {
  /** Takes in the new code. */
  goOn?: (change: Change) => Promise<void>;
  /** Keeps what the next page needs, because this one goes now. */
  leave?: () => void;
}
const dev: Dev = {};

const isMade = (one: unknown): one is Made =>
  typeof one === "object" && one !== null && "id" in one && "late" in one;
function read(text: string): Made {
  const one: unknown = JSON.parse(text);
  if (!isMade(one)) throw new Error("scripts/dev.ts says something else");
  return one;
}
/** The page that loads now is one for new code. */
const bring = (seconds: number): void => {
  document.cookie = `${DEV.again}=1; path=/; max-age=${String(seconds)}`;
};

let made = read(document.querySelector("#made")?.textContent ?? "");
/** The page began with this one. */
const { root } = made;
/** What is on the page, by the file that it begins with. */
const used = new Map<string, Late | undefined>();
/** Stands in the place of each `import()` in the page's code (scripts/named.ts). */
function late(file: string): Promise<unknown> {
  const now = made.late[file];
  used.set(file, now);
  return import(now?.address ?? file);
}

/** One line above the page, until all is well. */
function say(words: string | undefined): void {
  const id = "mistake";
  document.querySelector(`#${id}`)?.remove();
  if (words === undefined) return;
  const line = document.createElement("p");
  Object.assign(line, { id, role: "alert", textContent: words, title: words });
  line.style.cssText = `position: fixed; inset: 0 0 auto; z-index: 9; margin: 0; padding: 6px 12px;
    overflow: hidden; background: #b3261e; color: #fff; font: 13px/18px ui-monospace, monospace;
    text-overflow: ellipsis; white-space: nowrap`;
  document.body.append(line);
}
const whyOf = (error: unknown): string =>
  (error instanceof Error ? error.message : String(error)).replaceAll(/\s+/gu, " ");

async function take(now: Made): Promise<void> {
  made = now;
  say(now.mistake);
  if (now.mistake !== undefined) return;
  const others = [...used].filter(([file, was]) => now.late[file]?.address !== was?.address);
  if (now.root === root && others.length === 0) return;
  const change: Change = new Map(
    others.map(([file, was]) => [file, now.late[file]?.code === was?.code ? "looks" : "code"]),
  );
  if (now.root !== root || dev.goOn === undefined) {
    dev.leave?.();
    bring(5);
    location.reload();
    return;
  }
  await dev.goOn(change).catch((error: unknown) => {
    // The new code can't begin, so what was there stays, and the next change is one from that
    for (const [file, was] of others) used.set(file, was);
    say(`${now.saved}: ${whyOf(error)}`);
    throw error;
  });
}

const PAUSE = 1_000;
const pause = (): Promise<void> =>
  new Promise((go) => {
    setTimeout(go, PAUSE);
  });
const turn = (then: () => void): void => {
  document.addEventListener("visibilitychange", then, { once: true });
};
/** Waits for the next change. Nothing, when the server is away or nobody looks at the page any more. */
async function next(): Promise<Made | undefined> {
  const hidden = new AbortController();
  turn(() => {
    hidden.abort();
  });
  const address = `${DEV.changes}?document=${made.document}&after=${made.id}`;
  try {
    return read(await (await fetch(address, { signal: hidden.signal })).text());
  } catch {
    return undefined;
  }
}
async function hear(): Promise<void> {
  for (;;) {
    // A browser has only six lines to a server, for all of its tabs together. So whoever isn't seen has none
    if (document.hidden) await new Promise<void>(turn);
    const now = await next();
    if (now === undefined && !document.hidden) await pause();
    // oxlint-disable-next-line no-console -- where a developer looks for the rest
    else if (now !== undefined && now.id !== made.id) await take(now).catch(console.error);
  }
}

// Whoever loads it by hand sees what everybody sees who comes there
bring(0);
Object.assign(globalThis, { dev, late });
/** quickdraw-ui hasn't begun yet, so with this mistake there may be nothing else to see. */
const whenWrong = (error: unknown): void => {
  if (document.querySelector("canvas") === null) say(whyOf(error));
};
window.addEventListener("error", (event) => {
  whenWrong(event.error ?? event.message);
});
window.addEventListener("unhandledrejection", ({ reason }) => {
  whenWrong(reason);
});
document.addEventListener("DOMContentLoaded", () => {
  say(made.mistake);
  void hear();
});
