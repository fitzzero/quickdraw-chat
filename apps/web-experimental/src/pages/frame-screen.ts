// What the frame shows, and what each press on it does. A page takes the parts for a desk or those
// for a phone, and adds what is its own.
import { type Fill, each } from "@fitzzero/quickdraw-ui/draw";
import { signOut } from "@fitzzero/quickdraw-core/client/core";
import { API, HOME, SIGN_IN_AT, reload, toStandard } from "../app";
import { EACH_LOOK, LOOKS, type LookName } from "../looks/names";
import { APP, CODE, LOGO, whyOf } from "../standard";
import type { Service } from "./admin";
import { type Around, type Chat, type Frame, LATEST } from "./frame";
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
/** One comes to these by the menu about oneself. The bar says where one is all the same. */
const ABOUT_ME: readonly Entry[] = [
  { id: "/profile", name: "Profile" },
  { id: "/account", name: "Account" },
  { id: "/admin", name: "Admin" },
];
/** Whether somebody is on this page, or on one below it. */
const isAt = (id: string, path: string): boolean =>
  id === path || (id !== "/" && path.startsWith(`${id}/`));
/** A link to a page, and whether somebody is on it. */
export const leads = (path: string, { path: at }: Around) => ({ to: path, on: at === path });

const ChatLink = ({ id, title }: Chat, around: string): Part<"Chat"> => ({
  to: `/chats/${id}`,
  says: title,
  on: around === `/chats/${id}`,
});
const Gray = (_: number): Part<"Gray chat"> => ({});
const Other = ({ id, name }: Entry, at: string): Part<"Other page"> => ({
  to: id,
  says: name,
  on: id === at,
});

interface Choice {
  readonly look: LookName;
  readonly choose: (look: LookName) => void;
}
const LookRow = (id: LookName, { look, choose }: Choice): Part<"Each look"> => ({
  says: LOOKS[id].name,
  on: id === look,
  onPress: () => {
    choose(id);
  },
});
const choiceIn = ({ look }: Around, frame: Frame): Choice => ({
  look,
  choose: (chosen) => {
    frame.set({ look: chosen });
  },
});
/** All looks, and the one that is on. */
export const looks = (around: Around, frame: Frame) =>
  each(EACH_LOOK, LookRow, choiceIn(around, frame));
/** So many have room beside each other in the sidebar. */
const BESIDE = 3;
const SomeLooks = (from: number, choice: Choice): Part<"Some looks"> => ({
  "One look": each(EACH_LOOK.slice(from, from + BESIDE), LookRow, choice),
});
const LOOK_ROWS = EACH_LOOK.flatMap((_, k) => (k % BESIDE === 0 ? [k] : []));

/** What one reads at the switch for the night, when the look that is on has only one side. */
export function onlySide({ look }: Around): string | undefined {
  const { name, side, other } = LOOKS[look];
  if (side === undefined || other !== undefined) return undefined;
  return `“${name}” is ${side === "day" ? "bright" : "dark"}, by day and at night`;
}

const opening = (frame: Frame, what: Around["open"]) => (): void => {
  frame.open(what);
};

/** The latest chats, for whoever has some. Their places are there before it's known who that is. */
function latest(around: Around, frame: Frame) {
  const { who, chats, awaited, isFolded, path } = around;
  const isThere = typeof chats !== "string";
  const isAwaited = who === "connecting" && awaited !== undefined;
  const isWithChats = isAwaited || (typeof who !== "string" && !who.isGuest);
  const places = Array.from({ length: awaited ?? LATEST }, (_, k) => k + 1);
  return {
    Menu: [
      ...(isWithChats ? ["with chats" as const] : []),
      ...(isNarrow(around) ? ["with the code" as const] : []),
    ],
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
    "Gray chat": each(places, Gray),
    Again: frame.again,
  };
}

const ServiceLink = ({ id, name }: Service, path: string): Part<"Service"> => ({
  to: `/admin/${id}`,
  says: name,
  on: path === `/admin/${id}`,
});
const GrayService = (_: number): Part<"Gray service"> => ({});
/** The services stand in the menu, unless somebody has none, or isn't signed in. */
const hasServices = ({ path, who, services }: Around): boolean =>
  isAt("/admin", path) && who !== "nobody" && services.all?.length !== 0;
/** What stands there in the place of the pages. */
function servicesIn({ path, who, services: { all, error } }: Around) {
  const isLoading = all === undefined && error === undefined && who !== "too old";
  return {
    Services: isLoading ? "loading" : null,
    Service: each(all, ServiceLink, path),
    "Gray service": each([1, 2, 3], GrayService),
    "Back to App": HOME,
  } as const;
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
  const nobody = { name: "", email: "", face: null };
  const { name, email, face } = typeof around.who === "string" ? nobody : around.who;
  return {
    User: whoIs(around),
    Me: { says: name, onPress: opening(frame, "me") },
    Face: { src: face, letter: name },
    Name: name,
    Email: email,
    // It leads back to this page (go.ts)
    "Sign In": SIGN_IN_AT,
    "Load again": reload,
  } as const;
}

/** What stands beside a page, such as the members of a chat, only opens over it in a narrow window. */
export const hasRoom = ({ isPhone, across }: Around): boolean => !isPhone && across > 2;
/** Whoever isn't signed in is in no chat, wherever they are. */
const chatIn = ({ who, chat }: Around): Around["chat"] => (who === "nobody" ? undefined : chat);
/** The name of a chat needs the room more than some of what else is in the bar. */
const barIs = (around: Around): "with room" | "with details" =>
  chatIn(around) === undefined || hasRoom(around) ? "with room" : "with details";
/** What has words there as long as there's room for them. */
const inWords = <Words extends string>(around: Around, words: Words): Words | null =>
  barIs(around) === "with room" ? words : null;
/** Then some of what is in the bar of a desk stands in the sidebar. */
const isNarrow = (around: Around): boolean => around.isPhone || barIs(around) === "with details";
/** The home page has the looks at its lower edge, so there's no button for them. */
const hasLooks = ({ path }: Around): boolean => path === "/";

const sidebar = (around: Around, frame: Frame): Part<"Frame.Sidebar"> => ({
  is: [
    hasServices(around) ? "with the services" : "with the pages",
    ...(around.isPhone && !hasLooks(around) ? ["with the looks" as const] : []),
  ],
  Logo: LOGO,
  App: hasServices(around) ? "Admin" : APP,
  "Some looks": each(LOOK_ROWS, SomeLooks, choiceIn(around, frame)),
  Home: leads("/", around),
  ...latest(around, frame),
  // ── quickdraw-game:start ──
  Play: leads("/game", around),
  Scores: leads("/scores", around),
  // ── quickdraw-game:end ──
  // These aren't pages in the frame, so they come as documents of their own
  Boards: "/board",
  Lab: "/lab",
  Code: CODE,
  ...servicesIn(around),
  ...user(around, frame),
});

/** Changes over to the standard app. It's called the same where there's only room for its sign. */
const standard = {
  says: "Standard app",
  onPress: () => {
    toStandard();
  },
};
/** What the bar has on a desk and on a phone. */
function bar(
  around: Around,
  frame: Frame,
): Omit<Part<"Frame.Page.Header">, "is" | "Look" | "Its name" | "Standard" | "Code"> {
  const { path, isPhone } = around;
  const chat = chatIn(around);
  const at = [...MENU, ...ABOUT_ME].find(({ id }) => isAt(id, path));
  // A phone has room for one of both, and its menu leads to the pages, too
  const page = isPhone && chat !== undefined ? undefined : at;
  return {
    Where: [
      ...(page === undefined ? [] : ["on a page" as const]),
      ...(chat === null ? ["in some chat" as const] : []),
      ...(typeof chat === "string" ? ["in a chat" as const] : []),
    ],
    Here: page && { says: page.name, onPress: opening(frame, "pages") },
    Title: page?.name,
    "This chat": chat ?? undefined,
    Details: { says: "Details", onPress: opening(frame, "details") },
  };
}

/** Whoever signs out begins anew, so nothing of theirs is left. */
async function leave(frame: Frame): Promise<void> {
  frame.open(null);
  try {
    await signOut({ apiUrl: API });
    location.assign(HOME);
  } catch (error) {
    // The session may still be there
    frame.say(`Not signed out: ${whyOf(error)}`);
  }
}

/** All looks, at the button with the name of the one that is on. */
const lookMenu = (around: Around, frame: Frame) =>
  around.open === "looks"
    ? { "Each look": looks(around, frame), onClose: opening(frame, null) }
    : null;
/** What opens over a page. */
function over(around: Around, frame: Frame) {
  const { who, open, path, isPhone, isLost, isWaiting, says } = around;
  return {
    "User menu":
      open === "me" && typeof who !== "string"
        ? {
            is: who.isAdmin ? ("admin" as const) : null,
            Admin: leads("/admin", around),
            Profile: leads("/profile", around),
            Account: leads("/account", around),
            "Sign Out": () => {
              void leave(frame);
            },
            // On a phone, its button is in the sidebar, and that is still there then
            onClose: opening(frame, isPhone ? "menu" : null),
          }
        : null,
    "Page menu":
      open === "pages"
        ? { "Other page": each(MENU, Other, path), onClose: opening(frame, null) }
        : null,
    "Lost connection": isLost || isWaiting,
    Toast: says === null ? null : { "What happened": says },
  };
}

export const onDesk = (around: Around, frame: Frame) => ({
  Sidebar: sidebar(around, frame),
  Header: {
    ...bar(around, frame),
    is: hasLooks(around) ? barIs(around) : ([barIs(around), "with the look"] as const),
    Look: {
      is: inWords(around, "with its name"),
      says: `Look: ${LOOKS[around.look].name}`,
      onPress: opening(frame, "looks"),
    },
    "Its name": LOOKS[around.look].name,
    Standard: { ...standard, is: inWords(around, "in words") ?? ("as a sign" as const) },
    Code: CODE,
  },
  "Look menu": lookMenu(around, frame),
  ...over(around, frame),
});
export const onPhone = (around: Around, frame: Frame) => ({
  Header: {
    ...bar(around, frame),
    is: barIs(around) === "with details" ? ("with details" as const) : null,
    Open: { says: "Open menu", onPress: opening(frame, "menu") },
    Logo: LOGO,
    Standard: standard,
  },
  Sidebar:
    around.open === "menu" || around.open === "me"
      ? { ...sidebar(around, frame), onClose: opening(frame, null) }
      : null,
  ...over(around, frame),
});

/** What a page says that has nothing to show, and what its button does then. All is well without an error. */
export const sorry = ({ who }: Around, error: unknown, again: () => void) =>
  who === "too old"
    ? { Why: "There's a new version of this page.", "Try again": reload }
    : { Why: error === undefined ? undefined : whyOf(error), "Try again": again };
