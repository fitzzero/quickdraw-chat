// What the list of somebody's chats shows for each state, and the dialog in which one makes a new one.
import { type Fill, each, fill } from "@fitzzero/quickdraw-ui/draw/fill";
import { whyOf } from "../standard";
import { type Chat, type Chats, LONGEST, makeChat, watchChats } from "./chats";
import Drawing from "./chats-drawing";
import { look } from "./chats-look";
import { type Around, type Open, onDesk, onPhone, sorry } from "./frame-screen";
import { signedOut } from "./nowhere-screen";
import { type OurPage, type Setter, app, connection, frame } from "./pages";
import { isPhone } from "./windows";

interface State extends Open {
  readonly mine: Chats;
  /** What the dialog's field says, or nothing while it's closed. */
  readonly title: string | undefined;
  /** The new chat is on its way. */
  readonly isMaking: boolean;
  /** Why the server didn't make it. */
  readonly whyNot: string | undefined;
}
const CLOSED = { title: undefined, isMaking: false, whyNot: undefined } as const;

function aboutOf({ members, last }: Chat): string {
  const who = members === 1 ? "1 member" : `${String(members)} members`;
  return last === undefined ? who : `${who} · Last message ${last.toLocaleDateString()}`;
}
const YourChat = (chat: Chat): Fill<typeof Drawing, "Your chat"> => {
  const { id, title } = chat;
  const about = aboutOf(chat);
  return {
    to: `/chats/${id}`,
    says: `${title}, ${about}`,
    "Chat title": title,
    About: about,
  };
};
const Gray = (_: number): Fill<typeof Drawing, "Gray row"> => ({});

/** What is the page's own, on a desk as on a phone. */
function list({ mine, ...around }: Around & State, set: Setter<State>, again: () => void) {
  const { all, error } = mine;
  const hasFailed = error !== undefined || around.who === "too old";
  const without = hasFailed ? "failed" : "loading";
  const make = (): void => {
    set(() => ({ ...CLOSED, title: "" }));
  };
  return {
    "New Chat": make,
    All: all === undefined ? without : all.length === 0 ? "empty" : "filled",
    "Your chat": each(all, YourChat),
    Loading: around.isSlow ? "slow" : null,
    "Gray row": each([1, 2, 3], Gray),
    "Create Your First Chat": make,
    ...sorry(around, error, again),
  } as const;
}

/** The dialog waits for a new chat. Whoever has closed it, or has gone on, stays where they are. */
let isWaiting = false;
const enter = (chatId: string): void => {
  if (isWaiting) app.go("/chats/[chatId]", { chatId });
};
/** The dialog, while it's open. */
function ask({ title, isMaking, whyNot }: State, set: Setter<State>) {
  if (title === undefined) return null;
  const words = title.trim();
  const make = (): void => {
    set(() => ({ isMaking: true }));
    makeChat(connection, words).then(enter, (error: unknown) => {
      set(() => ({ isMaking: false, whyNot: whyOf(error) }));
    });
  };
  const canMake = words !== "" && !isMaking;
  const close = (): void => {
    set(() => CLOSED);
  };
  return {
    Ask: whyNot === undefined ? null : ("refused" as const),
    "Chat Title": {
      value: title,
      onType: (typed: string) => {
        set(() => ({ title: typed.slice(0, LONGEST) }));
      },
      onEnter: () => {
        if (canMake) make();
      },
    },
    "Why not": whyNot,
    Cancel: close,
    Create: canMake ? make : null,
    onClose: close,
  };
}

let held: ReturnType<typeof watchChats> | undefined;
const again = (): void => {
  held?.again();
};
const chats: OurPage<"/chats", State> = {
  tab: "Your Chats",
  skin: ({ puts }) => puts(look),
  // Whoever comes back sees at once what was there
  start: (_, before) => ({ mine: before?.mine ?? {}, ...CLOSED }),
  // When somebody else signs in, the page loads anew
  follow: (set, { me }) => {
    if (me === undefined) return undefined;
    const holding = watchChats(connection, me, (mine) => {
      set(() => ({ mine }));
    });
    held = holding;
    return () => {
      holding.end();
      isWaiting = false;
    };
  },
  show: (now, set) => {
    if (now.who === "nobody") return signedOut(now);
    isWaiting = now.isMaking;
    const own = list(now, set, again);
    const dialog = { "Name the chat": ask(now, set) };
    return isPhone(now)
      ? fill(Drawing, "Your chats phone", { ...onPhone(now, frame, set), Main: own, ...dialog })
      : fill(Drawing, "Your chats", { ...onDesk(now, frame, set), ...own, ...dialog });
  },
};
export default chats;
export { look };
