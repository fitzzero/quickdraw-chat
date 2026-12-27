// What one chat shows for each state, and the field in which one writes.
import { type Fill, each, fill } from "@fitzzero/quickdraw-ui/draw";
import type { Screen, Setter } from "@fitzzero/quickdraw-ui/engine";
import { here } from "../app";
import { letterOf, whyOf } from "../standard";
import type { Code, Stand } from "./addresses";
import { LONGEST, type Message, type Talk, say, watchChat } from "./chat";
import Drawing from "./chat-drawing";
import { look } from "./chat-look";
import type { Around } from "./frame";
import { onDesk, onPhone, sorry } from "./frame-screen";

/** One of my own that the server hasn't taken. */
interface Refused {
  readonly id: string;
  readonly words: string;
  readonly why: string;
}
interface State {
  readonly around: Around;
  readonly talk: Talk;
  /** What the field says. */
  readonly draft: string;
  /** One is on its way. The next one waits for it. */
  readonly isSending: boolean;
  readonly refused: readonly Refused[];
}

const time = new Intl.DateTimeFormat(undefined, { timeStyle: "short" });
const dayAndTime = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
/** The time, and before it the day unless that is today. */
const whenOf = (at: Date): string =>
  (at.toDateString() === new Date().toDateString() ? time : dayAndTime).format(at);

interface Does {
  readonly me: string | undefined;
  readonly retry: (one: Refused) => void;
  readonly dismiss: (one: Refused) => void;
}
const NOTHING = {
  ...{ Who: undefined, "What they wrote": undefined, When: undefined },
  ...{ "My name": undefined, "What I wrote": undefined, "When it went": undefined },
  ...{ "What didn't go": undefined, "Why not": undefined, Retry: undefined, Dismiss: undefined },
  ...{ "Theirs.Face.Letter": undefined, "Mine.Face.Letter": undefined },
} as const;
const Row = (
  one: Message | Refused,
  { me, retry, dismiss }: Does,
): Fill<typeof Drawing, "Message"> => {
  if ("why" in one) {
    return {
      ...NOTHING,
      is: "refused",
      "What didn't go": one.words,
      "Why not": `Not sent: ${one.why}`,
      Retry: () => {
        retry(one);
      },
      Dismiss: () => {
        dismiss(one);
      },
    };
  }
  const { by, name, words, at } = one;
  return by === me
    ? {
        ...NOTHING,
        is: "mine",
        "Mine.Face.Letter": letterOf(name),
        "My name": name,
        "What I wrote": words,
        "When it went": whenOf(at),
      }
    : {
        ...NOTHING,
        is: "theirs",
        "Theirs.Face.Letter": letterOf(name),
        Who: name,
        "What they wrote": words,
        When: whenOf(at),
      };
};

function stateOf(all: readonly unknown[] | undefined, older: Talk["older"]) {
  if (all === undefined) return "loading";
  if (all.length === 0) return "empty";
  return older === undefined ? "filled" : (["filled", "older"] as const);
}

function chatScreen(stand: Stand): Screen<State> {
  const { path, connection, frame } = stand;
  const id = path.split("/").at(-1) ?? "";
  // Whoever comes back sees at once what was there, and what they had begun to write
  let kept: Pick<State, "talk" | "draft" | "refused"> = { talk: {}, draft: "", refused: [] };
  let held: ReturnType<typeof watchChat> | undefined;
  let does: Does = { me: undefined, retry: () => undefined, dismiss: () => undefined };

  /** What is the page's own, on a desk as on a phone. */
  function own({ around, talk, draft, isSending, refused }: State, set: Setter<State>) {
    const { messages, older, closed, error } = talk;
    const send = (words: string): void => {
      set(() => ({ draft: "", isSending: true }));
      say(connection, id, words)
        .catch((why: unknown) => {
          set((now) => ({
            refused: [...now.refused, { id: crypto.randomUUID(), words, why: whyOf(why) }],
          }));
        })
        .finally(() => {
          set(() => ({ isSending: false }));
        });
    };
    const drop = ({ id: gone }: Refused): void => {
      set((now) => ({ refused: now.refused.filter((one) => one.id !== gone) }));
    };
    const me = typeof around.who === "string" ? undefined : around.who.id;
    if (does.me !== me) {
      does = {
        me,
        dismiss: drop,
        retry: (one) => {
          drop(one);
          send(one.words);
        },
      };
    }
    const words = draft.trim();
    const canSend = words !== "" && !isSending && !around.isLost;
    const all = messages && [...messages, ...refused];
    const hasFailed = error !== undefined || around.who === "too old";
    return {
      Main: closed ? "closed" : hasFailed ? "failed" : "open",
      Talk: stateOf(all, older),
      "Load older messages":
        older === "on their way"
          ? null
          : () => {
              held?.older();
            },
      Message: each(all, Row, does),
      Draft: {
        value: draft,
        onType: (typed: string) => {
          set(() => ({ draft: typed.slice(0, LONGEST) }));
        },
        onEnter: () => {
          if (canSend) send(words);
        },
      },
      Send: {
        says: "Send message",
        onPress: canSend
          ? () => {
              send(words);
            }
          : null,
      },
      Closed: closed ?? null,
      "Back to Chats": here("/chats"),
      ...sorry(around, error, () => {
        held?.again();
      }),
    } as const;
  }

  return {
    start: () => ({ around: frame.now, isSending: false, ...kept }),
    follow: (set) => {
      const stop = frame.follow((around) => {
        set(() => ({ around }));
      });
      held = watchChat(connection, id, (talk) => {
        kept = { ...kept, talk };
        if (frame.now.chat !== talk.title) frame.set({ chat: talk.title });
        set(() => ({ talk }));
      });
      return () => {
        stop();
        held?.end();
        held = undefined;
      };
    },
    show: (now, set) => {
      const { around, draft, refused } = now;
      kept = { ...kept, draft, refused };
      const mine = own(now, set);
      if (!around.isPhone) return fill(Drawing, "One chat", { ...onDesk(around, frame), ...mine });
      const { Main, ...inside } = mine;
      return fill(Drawing, "One chat phone", {
        ...onPhone(around, frame),
        Main: { is: Main, ...inside },
      });
    },
  };
}

export const chat: Code = {
  look,
  open: (stand) => {
    const screen = chatScreen(stand);
    return (show) => {
      show(screen);
    };
  },
};
