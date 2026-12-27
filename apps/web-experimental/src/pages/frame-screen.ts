// What the frame shows, and what each press on it does. A page takes the parts for a desk or those
// for a phone, and adds what is its own.
import { type Fill, type Press, each } from "@fitzzero/quickdraw-ui/draw";
import { signOut } from "@fitzzero/quickdraw-core/client/core";
import { API, HERE, SIGN_IN_AT, here, reload } from "../app";
import { LOOKS, type LookName } from "../looks/kept";
import { APP, CODE, letterOf, whyOf } from "../standard";
import type { Around, Chat, Frame } from "./frame";
import type Drawing from "./frame-drawing";

type Part<A extends string> = Fill<typeof Drawing, A>;

/** The pages in the menu, by the standard app's addresses. */
interface Entry {
  readonly id: string;
  readonly name: string;
}
const MENU: readonly Entry[] = [
  { id: "/", name: "Home" },
  { id: "/chats", name: "Chats" },
  // ── quickdraw-game:start ──
  { id: "/game", name: "Game" },
  { id: "/scores", name: "High Scores" },
  // ── quickdraw-game:end ──
];
/** A link to a page, and whether somebody is on it. */
const leads = (path: string, { path: at }: Around) => ({ to: here(path), on: at === path });

const ChatLink = ({ id, title }: Chat, around: string): Part<"Chat"> => ({
  to: here(`/chats/${id}`),
  says: title,
  on: around === `/chats/${id}`,
});
const Gray = (_: number): Part<"Gray line"> => ({});
const Other = ({ id, name }: Entry, at: string): Part<"Other page"> => ({
  to: here(id),
  says: name,
  on: id === at,
});
const Here = ({ name }: Entry, onPress: Press): Part<"Frame.Page.Bar.Where.Here"> => ({
  says: name,
  onPress,
  Title: name,
});

interface Choice {
  readonly look: LookName;
  readonly choose: (look: LookName) => void;
}
const LookRow = ({ id, name }: (typeof LOOKS)[number], { look, choose }: Choice): Part<"Look"> => ({
  says: name,
  on: id === look,
  onPress: () => {
    choose(id);
  },
});
/** The switch between the looks. */
const looks = ({ look }: Around, frame: Frame) =>
  each(LOOKS, LookRow, {
    look,
    choose: (chosen: LookName) => {
      frame.set({ look: chosen });
    },
  });

/** One function for one frame, so that no row runs again for nothing. */
const openers = new WeakMap<Frame, () => void>();
function pagesOf(frame: Frame): () => void {
  const known =
    openers.get(frame) ??
    ((): void => {
      frame.open("pages");
    });
  openers.set(frame, known);
  return known;
}
const closing = (frame: Frame) => (): void => {
  frame.open(null);
};

/** The latest chats, for whoever has some. */
function latest(around: Around, frame: Frame) {
  const { who, chats, isFolded, path } = around;
  const isThere = typeof chats !== "string";
  const isWithChats = typeof who !== "string" && !who.isGuest;
  return {
    Menu: isWithChats ? ("with chats" as const) : null,
    "All chats": leads("/chats", around),
    Fold: {
      says: isFolded ? "Show the latest chats" : "Hide the latest chats",
      onPress: () => {
        frame.set({ isFolded: !isFolded });
      },
    },
    Arrow: isFolded ? "›" : "⌄",
    Latest: isFolded ? null : isThere ? ("filled" as const) : chats,
    Chat: isThere ? each(chats, ChatLink, path) : undefined,
    "Gray line": each([1, 2, 3], Gray),
    Again: frame.again,
  };
}

/** What the lower end shows. */
function whoIs({ who, isSlow }: Around) {
  if (typeof who !== "string") return "signed in";
  if (who === "nobody") return "signed out";
  if (who === "too old") return who;
  return isSlow ? "slow" : "connecting";
}
/** Whoever is here. */
function user(around: Around, frame: Frame) {
  const { name, email } = typeof around.who === "string" ? { name: "", email: "" } : around.who;
  return {
    User: whoIs(around),
    Me: {
      says: name,
      onPress: () => {
        frame.open("me");
      },
    },
    Letter: letterOf(name),
    Name: name,
    Email: email,
    // It leads back to this page (go.ts)
    "Sign In": here(SIGN_IN_AT),
    "Load again": reload,
  } as const;
}

const sidebar = (around: Around, frame: Frame): Part<"Frame.Sidebar"> => ({
  is: around.isPhone ? "on a phone" : null,
  App: APP,
  Looks: { Look: looks(around, frame) },
  Home: leads("/", around),
  ...latest(around, frame),
  // ── quickdraw-game:start ──
  Play: leads("/game", around),
  Scores: leads("/scores", around),
  // ── quickdraw-game:end ──
  ...user(around, frame),
});

function bar(around: Around, frame: Frame): Omit<Part<"Frame.Page.Bar">, "Look"> {
  const { path, chat, isPhone } = around;
  const at = MENU.filter(({ id }) => id === path || (id !== "/" && path.startsWith(`${id}/`)));
  // A phone has room for one of them, and the menu leads to the pages, too
  const pages = isPhone && chat !== undefined ? [] : at;
  return {
    Where: chat === undefined ? null : "in a chat",
    Here: each(pages, Here, pagesOf(frame)),
    "This chat": chat,
    Standard: { to: path, says: "Open in the standard app" },
    Code: CODE,
  };
}

/** Whoever signs out begins anew, so nothing of theirs is left. */
async function leave(frame: Frame): Promise<void> {
  frame.open(null);
  try {
    await signOut({ apiUrl: API });
    location.assign(HERE);
  } catch (error) {
    // The session may still be there
    frame.say(`Not signed out: ${whyOf(error)}`);
  }
}

/** What opens over a page. */
function over(around: Around, frame: Frame) {
  const { who, open, path, isLost, isWaiting, says } = around;
  const onClose = closing(frame);
  return {
    "User menu":
      open === "me" && typeof who !== "string"
        ? {
            "About me": who.isAdmin ? ("admin" as const) : null,
            Admin: leads("/admin", around),
            Profile: leads("/profile", around),
            Account: leads("/account", around),
            "Sign Out": () => {
              void leave(frame);
            },
            onClose,
          }
        : null,
    "Page menu": open === "pages" ? { "Other page": each(MENU, Other, path), onClose } : null,
    "Lost connection": isLost || isWaiting,
    Toast: says === null ? null : { "What happened": says },
  };
}

export const onDesk = (around: Around, frame: Frame) => ({
  Sidebar: sidebar(around, frame),
  Bar: { ...bar(around, frame), Look: looks(around, frame) },
  ...over(around, frame),
});
export const onPhone = (around: Around, frame: Frame) => ({
  Bar: {
    ...bar(around, frame),
    Open: {
      says: "Open menu",
      onPress: () => {
        frame.open("menu");
      },
    },
  },
  Sidebar: around.open === "menu" ? { ...sidebar(around, frame), onClose: closing(frame) } : null,
  ...over(around, frame),
});

/** What a page says that has nothing to show, and what its button does then. */
export const sorry = ({ who }: Around, error: unknown, again: () => void) =>
  who === "too old"
    ? { Why: "There's a new version of this page.", "Try again": reload }
    : { Why: whyOf(error), "Try again": again };
