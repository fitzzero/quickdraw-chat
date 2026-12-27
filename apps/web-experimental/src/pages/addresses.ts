// Every address of the app, and what stands there: a page of this app, one that only the standard
// app has so far, or nothing.
import type { QuickdrawConnection } from "@fitzzero/quickdraw-core/client/core";
import type { Screen } from "@fitzzero/quickdraw-ui/engine";
import { APP } from "../standard";
import type { Frame } from "./frame";
import type { PageLook } from "../looks/look";

/** What a page is made with. */
export interface Stand {
  /** Where it is, by the standard app's address: a page such as a chat finds its id in there. */
  readonly path: string;
  readonly connection: QuickdrawConnection;
  readonly frame: Frame;
  /** Goes to a page of this app, by the standard app's address, as a press on a link does. */
  readonly go: (path: string) => void;
}
/** Gives a page to whoever shows it, whatever its state is like. */
type Shows = (show: <S extends object>(screen: Screen<S>) => void) => void;
/** The code of a page, and what it looks like. */
export interface Code {
  readonly look: PageLook;
  readonly open: (stand: Stand) => Shows;
}
export interface Page {
  /** It stands in the browser's tab. */
  readonly title: string;
  /** Its code and its drawing come only when somebody goes there. */
  readonly load: () => Promise<Code>;
  /** It's there for whoever is signed in. Everybody else reads that in its place (`SIGNED_OUT`). */
  readonly isPrivate?: true;
}

/** The pages that this app has, by the standard app's addresses. */
const OURS: Readonly<Record<string, Page>> = {
  "/": {
    title: APP,
    load: async () => (await import("./home-screen")).home,
  },
  "/chats": {
    title: "Your Chats",
    load: async () => (await import("./chats-screen")).chats,
    isPrivate: true,
  },
  "/chats/[chatId]": {
    // Until it says its own
    title: "Chat",
    load: async () => (await import("./chat-screen")).chat,
    isPrivate: true,
  },
  "/auth/login": {
    title: "Sign In",
    load: async () => (await import("./signin-screen")).signIn,
  },
  // ── quickdraw-game:start ──
  "/scores": {
    title: "High Scores",
    load: async () => (await import("./scores-screen")).scores,
  },
  // ── quickdraw-game:end ──
};
const NOT_YET: Page = {
  title: "Not here yet",
  load: async () => (await import("./nowhere-screen")).notYet,
};
/** In the place of each private page, for whoever isn't signed in. */
export const SIGNED_OUT = async (): Promise<Code> => (await import("./nowhere-screen")).signedOut;
const NOWHERE: Page = {
  title: "Not Found",
  load: async () => (await import("./nowhere-screen")).nowhere,
};

/** Whether an address is one of these: `/chats/[chatId]` stands for any chat. */
const isLike = (path: string, address: string): boolean => {
  const [names, own] = [path.split("/"), address.split("/")];
  return (
    names.length === own.length &&
    own.every((name, k) => name === names[k] || (name.startsWith("[") && names[k] !== ""))
  );
};

/** `standard` are the addresses of the standard app. */
export function pageAt(path: string, standard: readonly string[]): Page {
  const address = standard.find((one) => isLike(path, one));
  return address === undefined ? NOWHERE : (OURS[address] ?? NOT_YET);
}
