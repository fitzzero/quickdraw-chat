// Two web apps have the same addresses: this one, and the standard one (apps/web). What both have to know
// of each other is in here: which addresses are ours, and which app somebody has chosen. The standard app's
// next.config.mjs reads it, its switch, the build here and the browser tests. So a new page is one line
// here, and then the compiler asks for its code (src/pages/pages.ts). Next.js reads this file as it is,
// before anything is built, so it imports nothing.

/**
 * All files of this app are in this folder of the standard app's `public`. No page can ever have that
 * address: Next.js makes none out of a folder whose name begins with "_".
 */
export const FILES = "/_ui";
/**
 * While one develops, there's nothing in that folder: scripts/dev.ts makes each file when a browser asks for it. It
 * listens here, where only this computer reaches it, and the standard app's web server passes on what is below
 * `FILES`. So all of it is at one address, whatever device asks. `port` is the web server's.
 */
export const madeAt = (port = ""): string =>
  `http://127.0.0.1:${String(10_000 + Number(port === "" ? "3000" : port))}`;
/**
 * Only a page that scripts/dev.ts has made knows these (src/dev): where it waits for the next change, what it leaves to
 * the page that loads after it, and the cookie that it brings along then. scripts/served.ts looks for all of them in a
 * finished build.
 */
export const DEV = {
  changes: "/_ui/changes",
  kept: "quickdraw-goes-on",
  again: "quickdraw-again",
} as const;

/** The pages that all stand in one frame, and the name of the HTML of each. `[chatId]` stands for any chat. */
export const PAGES = {
  "/": "home",
  "/chats": "chats",
  "/chats/[chatId]": "chat",
  "/auth/login": "signin",
  "/account": "account",
  "/profile": "profile",
  "/admin": "admin",
  "/inputs": "inputs",
  // ── quickdraw-game:start ──
  "/scores": "scores",
  // ── quickdraw-game:end ──
} as const;

/** What is a document of its own, outside of that frame. */
export const DOCUMENTS = {
  "/board": "boards",
  "/board/[id]": "board",
  "/lab": "lab",
  // This one loads no script. So scripts/parts.ts copies it, and doesn't have it among its own DOCUMENTS
  "/auth/callback": "callback",
} as const;

/** Whether an address is one of these: `/chats/[chatId]` stands for any chat. */
export function isLike(path: string, address: string): boolean {
  const [names, own] = [path.split("/"), address.split("/")];
  return (
    names.length === own.length &&
    own.every((name, k) => name === names[k] || (name.startsWith("[") && names[k] !== ""))
  );
}
/** Whether this app has something there. */
export const isOurs = (path: string): boolean =>
  Object.keys({ ...PAGES, ...DOCUMENTS }).some((address) => isLike(path, address));

/**
 * Whoever wants the standard app has this cookie, and everybody else gets this app. The web server has to
 * know that before it sends a page, so it's a cookie and nothing else.
 */
export const CHOICE = { name: "app", value: "standard" } as const;
/** So long a browser remembers it, in seconds. Safari does for a week at most, so each visit counts anew. */
const A_YEAR = 365 * 24 * 60 * 60;

/** Whether somebody wants the standard app on this device. */
export const isStandardChosen = (): boolean =>
  document.cookie.split("; ").includes(`${CHOICE.name}=${CHOICE.value}`);
/** Remembers that they do, or that they don't. */
export function chooseStandard(isChosen: boolean): void {
  const age = isChosen ? A_YEAR : 0;
  const secure = location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${CHOICE.name}=${CHOICE.value}; Path=/; SameSite=Lax; Max-Age=${String(age)}${secure}`;
}
