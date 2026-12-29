// Every address of the app, and what stands there: a page of this app, something else that comes from
// the server, such as a page that only the standard app has, or nothing.
import type { QuickdrawConnection } from "@fitzzero/quickdraw-core/client/core";
import type { Screen } from "@fitzzero/quickdraw-ui/engine";
import { DOCUMENTS, type PAGES, isLike } from "../ours";
import { TITLE } from "../standard";
import type { Around, Frame } from "./frame";
import type { PageLook } from "../looks/look";

/** What a page is made with. */
export interface Stand {
  /** Where it is: a page such as a chat finds its id in there. */
  readonly path: string;
  readonly connection: QuickdrawConnection;
  readonly frame: Frame;
  /** Goes to a page of this app, as a press on a link does. */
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
  /** The name of its HTML (ours.ts). The build looks for the code of that page in `<file>-screen.ts`. */
  readonly file: string;
  /** What it shows at first depends on the question behind its address, which the build doesn't know. */
  readonly readsQuestion?: true;
}

/** Every page of `PAGES` stands here with its file, or this doesn't compile. */
type Table = {
  readonly [Address in keyof typeof PAGES]: Own & { readonly file: (typeof PAGES)[Address] };
};
/** The pages that this app has, by their addresses. */
export const OURS: Readonly<Record<string, Own>> = {
  "/": {
    file: "home",
    title: TITLE,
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
  "/admin": {
    file: "admin",
    title: "Admin Dashboard",
    load: async () => (await import("./admin-screen")).admin,
    isPrivate: true,
  },
  // ── quickdraw-game:start ──
  "/scores": {
    file: "scores",
    title: "High Scores",
    load: async () => (await import("./scores-screen")).scores,
  },
  // ── quickdraw-game:end ──
} satisfies Table;
/** In the place of each private page, for whoever isn't signed in. */
export const SIGNED_OUT = async (): Promise<Code> => (await import("./nowhere-screen")).signedOut;
const NOWHERE: Page = {
  title: "Not Found",
  load: async () => (await import("./nowhere-screen")).nowhere,
};

/** Our own page for this path, if there's one. */
export const ownAt = (path: string): Own | undefined =>
  Object.entries(OURS).find(([address]) => isLike(path, address))?.[1];

export const pageAt = (path: string): Page => ownAt(path) ?? NOWHERE;
/**
 * Whether the script of our pages draws what stands there, which can also be that there's nothing. All
 * the rest comes from the server, so it has to be loaded: a document of its own, a file, and a page that
 * only the standard app has. `standard` are the addresses of that one.
 */
export const isDrawn = (path: string, standard: readonly string[]): boolean =>
  ownAt(path) !== undefined ||
  !(
    path.includes(".") || [...standard, ...Object.keys(DOCUMENTS)].some((one) => isLike(path, one))
  );
