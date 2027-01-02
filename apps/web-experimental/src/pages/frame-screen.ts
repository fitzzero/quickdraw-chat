// What the frame shows, and what each press on it does. A page takes the parts for a desk or those
// for a phone, and adds what is its own.
import { type Fill, each } from "@fitzzero/quickdraw-ui/draw/fill";
import { signOut } from "@fitzzero/quickdraw-core/client/core";
import { API, HOME, SIGN_IN_AT, reload, toStandard } from "../app";
import { EACH_LOOK, LOOKS, type LookName } from "../looks/names";
import { APP, CODE, LOGO, whyOf } from "../standard";
import type { Service } from "./admin";
import { type Chat, type Frame, LATEST } from "./frame";
import type Drawing from "./frame-drawing";
import type { Setter, SharedNow } from "./pages";
import { across, isPhone } from "./windows";

type Part<A extends string> = Fill<typeof Drawing, A>;

/** What each page has in its own state, so it closes when somebody goes on. */
export interface Open {
  /** What lies over the page: the sidebar on a phone, what is about oneself, the other pages, or all looks. */
  readonly open?: "menu" | "me" | "pages" | "looks" | "details" | null;
}
/** All that the frame shows. */
export interface Around extends SharedNow, Open {
  /** What the chat is called that somebody is in, or null as long as nobody knows that. Only its page says this. */
  readonly chat?: string | null | undefined;
}
type Opens = Setter<Open>;

/** The pages in the menu, by their addresses. */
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
  { id: "/inputs", name: "Inputs" },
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
export const leads = (path: string, { here }: Around) => ({ to: path, on: here.path === path });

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

/** Opens this over the page, or closes what is open. Whoever does that has read what the frame said. */
const opening = (frame: Frame, set: Opens, open: Open["open"]) => (): void => {
  set(() => ({ open }));
  frame.set({ says: null });
};

/** Whether somebody has chats. Their place is there before it's known who that is. */
export const hasChats = ({ who, awaited }: Around): boolean =>
  (who === "connecting" && awaited !== undefined) || (typeof who !== "string" && !who.isGuest);
/** The latest chats, for whoever has some. */
function latest(around: Around, frame: Frame) {
  const { chats, awaited, isFolded, here } = around;
  const isThere = typeof chats !== "string";
  const places = Array.from({ length: awaited ?? LATEST }, (_, k) => k + 1);
  return {
    Menu: [
      ...(hasChats(around) ? ["with chats" as const] : []),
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
    Chat: isThere ? each(chats, ChatLink, here.path) : undefined,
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
const hasServices = ({ here, who, services }: Around): boolean =>
  isAt("/admin", here.path) && who !== "nobody" && services.all?.length !== 0;
/** What stands there in the place of the pages. */
function servicesIn({ here, who, services: { all, error } }: Around) {
  const isLoading = all === undefined && error === undefined && who !== "too old";
  return {
    Services: isLoading ? "loading" : null,
    Service: each(all, ServiceLink, here.path),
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
const NOBODY = { name: "", email: "", face: null };
const meIn = ({ who }: Around) => (typeof who === "string" ? NOBODY : who);
/** Whoever is here. */
export function user(around: Around, frame: Frame, set: Opens) {
  const { name, face } = meIn(around);
  return {
    User: whoIs(around),
    Me: { says: name, onPress: opening(frame, set, "me") },
    Face: { src: face, letter: name },
    // It leads back to this page (pages-page.ts)
    "Sign In": SIGN_IN_AT,
    "Load again": reload,
  } as const;
}

/** What stands beside a page, such as the members of a chat, only opens over it in a narrow window. */
export const hasRoom = (around: Around): boolean => across(around) > 2;
/** Whoever isn't signed in is in no chat, wherever they are. */
const chatIn = ({ who, chat }: Around): Around["chat"] => (who === "nobody" ? undefined : chat);
/** The name of a chat needs the room more than some of what else is in the bar. */
const barIs = (around: Around): "with room" | "with details" =>
  chatIn(around) === undefined || hasRoom(around) ? "with room" : "with details";
/** What has words there as long as there's room for them. */
const inWords = <Words extends string>(around: Around, words: Words): Words | null =>
  barIs(around) === "with room" ? words : null;
/** Then some of what is in the bar of a desk stands in the sidebar. */
const isNarrow = (around: Around): boolean => isPhone(around) || barIs(around) === "with details";
/** The home page has the looks at its lower edge, so its menu has none. */
const hasLooks = ({ here }: Around): boolean => here.path === "/";

const sidebar = (around: Around, frame: Frame, set: Opens): Part<"Frame.Sidebar"> => ({
  is: [
    hasServices(around) ? "with the services" : "with the pages",
    ...(isPhone(around) && !hasLooks(around) ? ["with the looks" as const] : []),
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
  Inputs: leads("/inputs", around),
  // These aren't pages in the frame, so they come as documents of their own
  Boards: "/board",
  Lab: "/lab",
  Code: CODE,
  ...servicesIn(around),
  ...user(around, frame, set),
  Name: meIn(around).name,
  Email: meIn(around).email,
});

/** Changes over to the standard app. It's called the same where there's only room for its sign. */
export const standard = {
  says: "Standard app",
  onPress: () => {
    toStandard();
  },
};
/** What the bar has on a desk and on a phone. */
function bar(
  around: Around,
  frame: Frame,
  set: Opens,
): Omit<Part<"Frame.Page.Header">, "is" | "Look" | "Its name" | "Standard" | "Code"> {
  const chat = chatIn(around);
  const at = [...MENU, ...ABOUT_ME].find(({ id }) => isAt(id, around.here.path));
  // A phone has room for one of both, and its menu leads to the pages, too
  const page = isPhone(around) && chat !== undefined ? undefined : at;
  return {
    Where: [
      ...(page === undefined ? [] : ["on a page" as const]),
      ...(chat === null ? ["in some chat" as const] : []),
      ...(typeof chat === "string" ? ["in a chat" as const] : []),
    ],
    Here: page && { says: page.name, onPress: opening(frame, set, "pages") },
    Title: page?.name,
    "This chat": chat ?? undefined,
    Details: { says: "Details", onPress: opening(frame, set, "details") },
  };
}

/** Whoever signs out begins anew, so nothing of theirs is left. */
async function leave(frame: Frame, set: Opens): Promise<void> {
  opening(frame, set, null)();
  try {
    await signOut({ apiUrl: API });
    location.assign(HOME);
  } catch (error) {
    // The session may still be there
    frame.say(`Not signed out: ${whyOf(error)}`);
  }
}

/** All looks, at the button with the name of the one that is on. */
const lookMenu = (around: Around, frame: Frame, set: Opens) =>
  around.open === "looks"
    ? { "Each look": looks(around, frame), onClose: opening(frame, set, null) }
    : null;
/** The other pages, at the name of this one. */
const pageMenu = ({ open, here }: Around, frame: Frame, set: Opens) =>
  open === "pages"
    ? { "Other page": each(MENU, Other, here.path), onClose: opening(frame, set, null) }
    : null;
/** What opens over each page. */
export function over(around: Around, frame: Frame, set: Opens) {
  const { who, open, here, isLost, says } = around;
  return {
    "User menu":
      open === "me" && typeof who !== "string"
        ? {
            is: who.isAdmin ? ("admin" as const) : null,
            Admin: leads("/admin", around),
            Profile: leads("/profile", around),
            Account: leads("/account", around),
            "Sign Out": () => {
              void leave(frame, set);
            },
            // On a phone, its button is in the sidebar, and that is still there then
            onClose: opening(frame, set, isPhone(around) ? "menu" : null),
          }
        : null,
    // Or the next page takes long: its code is on its way, or the web server is away
    "Lost connection": isLost || here.goingTo !== undefined,
    Toast: says === null ? null : { "What happened": says },
  };
}

export const onDesk = (around: Around, frame: Frame, set: Opens) => ({
  Sidebar: sidebar(around, frame, set),
  Header: {
    ...bar(around, frame, set),
    is: barIs(around),
    Look: {
      is: inWords(around, "with its name"),
      says: `Look: ${LOOKS[around.look].name}`,
      onPress: opening(frame, set, "looks"),
    },
    "Its name": LOOKS[around.look].name,
    Standard: { ...standard, is: inWords(around, "in words") ?? ("as a sign" as const) },
    Code: CODE,
  },
  "Look menu": lookMenu(around, frame, set),
  "Page menu": pageMenu(around, frame, set),
  ...over(around, frame, set),
});
/** On a phone, the menu lies over the page, as soon as somebody opens it with this button in the bar. */
export const opener = (frame: Frame, set: Opens) => ({
  Open: { says: "Open menu", onPress: opening(frame, set, "menu") },
});
export const drawer = (around: Around, frame: Frame, set: Opens) => ({
  Sidebar:
    around.open === "menu" || around.open === "me"
      ? { ...sidebar(around, frame, set), onClose: opening(frame, set, null) }
      : null,
});
export const onPhone = (around: Around, frame: Frame, set: Opens) => ({
  Header: {
    ...bar(around, frame, set),
    ...opener(frame, set),
    is: barIs(around) === "with details" ? ("with details" as const) : null,
    Logo: LOGO,
    Standard: standard,
  },
  ...drawer(around, frame, set),
  "Page menu": pageMenu(around, frame, set),
  ...over(around, frame, set),
});

/** What a page says that has nothing to show, and what its button does then. All is well without an error. */
export const sorry = ({ who }: Around, error: unknown, again: () => void) =>
  who === "too old"
    ? { Why: "There's a new version of this page.", "Try again": reload }
    : { Why: error === undefined ? undefined : whyOf(error), "Try again": again };
