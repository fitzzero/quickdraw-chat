// What the list of somebody's chats shows for each state, and the dialog in which one makes a new one.
import { type Fill, each, fill } from "@fitzzero/quickdraw-ui/draw";
import type { Screen, Setter } from "@fitzzero/quickdraw-ui/engine";
import { here } from "../app";
import { whyOf } from "../standard";
import type { Code, Stand } from "./addresses";
import { type Chat, type Chats, LONGEST, makeChat, watchChats } from "./chats";
import Drawing from "./chats-drawing";
import { look } from "./chats-look";
import type { Around } from "./frame";
import { onDesk, onPhone, sorry } from "./frame-screen";

interface State {
  readonly around: Around;
  readonly chats: Chats;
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
    to: here(`/chats/${id}`),
    says: `${title}, ${about}`,
    "Chat title": title,
    About: about,
  };
};
const Gray = (_: number): Fill<typeof Drawing, "Gray row"> => ({});

/** What is the page's own, on a desk as on a phone. */
function list({ around, chats }: State, set: Setter<State>, again: () => void) {
  const { all, error } = chats;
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

/** The dialog, while it's open. `enter` goes into the new chat. */
function ask(
  { title, isMaking, whyNot }: State,
  set: Setter<State>,
  { connection }: Stand,
  enter: (id: string) => void,
) {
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

function chatsScreen(stand: Stand): Screen<State> {
  const { connection, frame, go } = stand;
  // Whoever comes back sees at once what was there
  let chats: Chats = {};
  let again = (): void => undefined;
  /** The dialog waits for a new chat. Whoever has closed it, or has gone on, stays where they are. */
  let isWaiting = false;
  const enter = (chat: string): void => {
    if (isWaiting) go(`/chats/${chat}`);
  };
  return {
    start: () => ({ around: frame.now, chats, ...CLOSED }),
    follow: (set) => {
      let held: ReturnType<typeof watchChats> | undefined;
      const hear = (around: Around): void => {
        // When somebody else signs in, the page loads anew
        if (around.me !== undefined) {
          held ??= watchChats(connection, around.me, (now) => {
            chats = now;
            set(() => ({ chats }));
          });
        }
        set(() => ({ around }));
      };
      const stop = frame.follow(hear);
      hear(frame.now);
      again = () => {
        held?.again();
      };
      return () => {
        stop();
        held?.end();
        isWaiting = false;
      };
    },
    show: (now, set) => {
      const { around } = now;
      isWaiting = now.isMaking;
      const own = list(now, set, () => {
        again();
      });
      const dialog = { "Name the chat": ask(now, set, stand, enter) };
      return around.isPhone
        ? fill(Drawing, "Your chats phone", { ...onPhone(around, frame), Main: own, ...dialog })
        : fill(Drawing, "Your chats", { ...onDesk(around, frame), ...own, ...dialog });
    },
  };
}

export const chats: Code = {
  look,
  open: (stand) => {
    const screen = chatsScreen(stand);
    return (show) => {
      show(screen);
    };
  },
};
