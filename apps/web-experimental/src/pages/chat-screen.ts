// What one chat shows for each state, and the field in which one writes.
import { type Fill, each, fill } from "@fitzzero/quickdraw-ui/draw";
import type { Screen, Setter } from "@fitzzero/quickdraw-ui/engine";
import { whyOf } from "../standard";
import type { Code, Stand } from "./addresses";
import { LONGEST, LiveChat, type Message, type Talk } from "./chat";
import Drawing from "./chat-drawing";
import { look } from "./chat-look";
import type { Around } from "./frame";
import { leads, onDesk, onPhone, sorry } from "./frame-screen";
import { Outbox, type Refused } from "./outbox";

interface State {
  readonly around: Around;
  readonly talk: Talk;
  /** What the field says. */
  readonly draft: string;
}

const time = new Intl.DateTimeFormat(undefined, { timeStyle: "short" });
const dayAndTime = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
/** The time, and before it the day unless that is today. */
const whenOf = (at: Date): string =>
  (at.toDateString() === new Date().toDateString() ? time : dayAndTime).format(at);

type MessageRow = Fill<typeof Drawing, "Message">;
/** Nothing of the state that isn't there, or its words would stand in the page unseen. */
const NOT_THEIRS = {
  ...{ "Theirs.Side": undefined, "Theirs.Beside.Bubble": undefined, Who: undefined },
  ...{ "What they wrote": undefined, When: undefined },
} as const;
const NOT_MINE = {
  ...{ "Mine.Side": undefined, "Mine.Beside.Bubble": undefined, "My name": undefined },
  ...{ "What I wrote": undefined, "When it went": undefined },
} as const;
/** Who has written it: that's only there where it doesn't go on from the one above it. */
const whoIn = ({ name, face, isFirst }: Message) =>
  isFirst
    ? ({ is: "first", name, face: { src: face, letter: name } } as const)
    : ({ is: null, name: undefined, face: undefined } as const);
const Row = (message: Message, me: string | undefined): MessageRow => {
  const { by, words } = message;
  const [{ is, name, face }, when] = [whoIn(message), whenOf(message.at)];
  if (by === me) {
    const mine = { "Mine.Side": is, "Mine.Side.Face": face, "Mine.Beside.Bubble": is };
    const says = { "My name": name, "What I wrote": words, "When it went": when };
    return { is: is ? [is, "mine"] : "mine", ...NOT_THEIRS, ...mine, ...says };
  }
  const theirs = { "Theirs.Side": is, "Theirs.Side.Face": face, "Theirs.Beside.Bubble": is };
  const says = { Who: name, "What they wrote": words, When: when };
  return { is: is ? [is, "theirs"] : "theirs", ...NOT_MINE, ...theirs, ...says };
};
const Coming = (message: Message): Fill<typeof Drawing, "Coming"> => {
  const { is, name, face } = whoIn(message);
  const mine = { is, Side: is, Face: face, Bubble: is, "My own name": name };
  return { ...mine, "What I'm sending": message.words };
};

interface Does {
  readonly retry: (id: string) => void;
  readonly dismiss: (id: string) => void;
}
const NotSent = (
  { id, words, error }: Refused,
  { retry, dismiss }: Does,
): Fill<typeof Drawing, "Refused"> => ({
  "What didn't go": words,
  "Why not": `Not sent: ${whyOf(error)}`,
  Retry: () => {
    retry(id);
  },
  Dismiss: () => {
    dismiss(id);
  },
});

/** What the list of messages shows besides them. */
function besides({ messages, coming = [], refused = [], older }: Talk) {
  if (messages === undefined) return "loading";
  if (messages.length + coming.length + refused.length === 0) return "empty";
  return older === undefined ? null : "older";
}

/** The field below them, and its button. */
function write({ around, talk, draft }: State, set: Setter<State>, send: (words: string) => void) {
  const words = draft.trim();
  const canSend = words !== "" && !talk.isSending && !around.isLost && talk.messages !== undefined;
  const go = (): void => {
    set(() => ({ draft: "" }));
    send(words);
  };
  return {
    Draft: {
      value: draft,
      onType: (typed: string) => {
        set(() => ({ draft: typed.slice(0, LONGEST) }));
      },
      onEnter: () => {
        if (canSend) go();
      },
    },
    Send: {
      is: canSend ? "ready" : "nothing to send",
      says: "Send message",
      onPress: canSend ? go : null,
    },
  } as const;
}

function chatScreen({ path, connection, frame }: Stand): Screen<State> {
  const id = path.split("/").at(-1) ?? "";
  // Whoever comes back finds what they had begun to write, and what became of what they have sent
  let kept = "";
  let outbox: Outbox | undefined;
  let live: LiveChat | undefined;
  const does: Does = {
    retry: (gone) => {
      outbox?.retry(gone);
    },
    dismiss: (gone) => {
      outbox?.dismiss(gone);
    },
  };

  /** What is the page's own, on a desk as on a phone. */
  function own(now: State, set: Setter<State>) {
    const { around, talk } = now;
    const { messages, coming, refused, older, closed, error } = talk;
    const hasFailed = error !== undefined || around.who === "too old";
    return {
      Main: closed ? "closed" : hasFailed ? "failed" : "open",
      Talk: besides(talk),
      "Load older messages":
        older === "there"
          ? () => {
              live?.older();
            }
          : null,
      Message: each(messages, Row, around.me),
      Coming: each(coming, Coming),
      Refused: each(refused, NotSent, does),
      ...write(now, set, (words) => {
        outbox?.send(words);
      }),
      Closed: closed ?? null,
      "Back to Chats": leads("/chats", around),
      ...sorry(around, error, () => {
        live?.again();
      }),
    } as const;
  }

  return {
    start: () => ({ around: frame.now, talk: {}, draft: kept }),
    follow: (set) => {
      const hear = (around: Around): void => {
        const { me } = around;
        // When somebody else signs in, the page loads anew
        if (me !== undefined && live === undefined) {
          outbox ??= new Outbox(connection, { id, me });
          live = new LiveChat(connection, { id, me }, outbox, (talk) => {
            set(() => ({ talk }));
            if (frame.now.chat !== talk.title) frame.set({ chat: talk.title });
          });
          // Its first word changes the frame, and that leads back to here
          live.start();
        }
        set(() => ({ around }));
      };
      const stop = frame.follow(hear);
      hear(frame.now);
      return () => {
        stop();
        live?.end();
        live = undefined;
        frame.set({ chat: undefined });
      };
    },
    show: (now, set) => {
      const { around, draft } = now;
      kept = draft;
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
