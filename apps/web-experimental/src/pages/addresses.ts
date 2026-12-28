// Every address of the app, and what stands there: a page of this app, one that only the standard
// app has so far, or nothing.
import type { QuickdrawConnection } from "@fitzzero/quickdraw-core/client/core";
import type { Screen } from "@fitzzero/quickdraw-ui/engine";
import { APP } from "../standard";
import type { Around, Frame } from "./frame";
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
/** What the state of each page has: what the frame around it knows. */
export interface Framed {
  readonly around: Around;
}
/** Gives a page to whoever shows it, whatever else is in its state. */
type Shows = (show: <S extends Framed>(screen: Screen<S>) => void) => void;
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
  /** One is in a chat there, and what that's called comes later (`Around`). */
  readonly chat?: null;
}
/** A page that this app has. */
interface Own extends Page {
  /**
   * The name of its HTML, which the standard app sends for this address (its next.config.mjs). The build
   * looks for the code of that page in `<file>-screen.ts`.
   */
  readonly file: string;
  /** What it shows at first depends on the question behind its address, which the build doesn't know. */
  readonly readsQuestion?: true;
}

/** The pages that this app has, by the standard app's addresses. */
export const OURS: Readonly<Record<string, Own>> = {
  "/": {
    file: "home",
    title: APP,
    load: async () => (await import("./home-screen")).home,
  },
  "/chats": {
    file: "chats",
    title: "Your Chats",
    load: async () => (await import("./chats-screen")).chats,
    isPrivate: true,
  },
  "/chats/[chatId]": {
    file: "chat",
    // Until it says its own
    title: "Chat",
    chat: null,
    load: async () => (await import("./chat-screen")).chat,
    isPrivate: true,
  },
  "/auth/login": {
    file: "signin",
    title: "Sign In",
    load: async () => (await import("./signin-screen")).signIn,
    readsQuestion: true,
  },
  "/account": {
    file: "account",
    title: "Account Settings",
    load: async () => (await import("./account-screen")).account,
    isPrivate: true,
  },
  "/profile": {
    file: "profile",
    title: "Profile",
    load: async () => (await import("./profile-screen")).profile,
    isPrivate: true,
  },
  // ── quickdraw-game:start ──
  "/scores": {
    file: "scores",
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

/** Our own page for this path, if there's one. */
export const ownAt = (path: string): Own | undefined =>
  Object.entries(OURS).find(([address]) => isLike(path, address))?.[1];

/** `standard` are the addresses of the standard app. */
export function pageAt(path: string, standard: readonly string[]): Page {
  const address = standard.find((one) => isLike(path, one));
  return address === undefined ? NOWHERE : (OURS[address] ?? NOT_YET);
}
