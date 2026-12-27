// What one chat shows for each state, and the field in which one writes.
import { type Fill, each, fill } from "@fitzzero/quickdraw-ui/draw";
import type { Screen, Setter } from "@fitzzero/quickdraw-ui/engine";
import { here } from "../app";
import { letterOf, whyOf } from "../standard";
import type { Code, Stand } from "./addresses";
import { type Chatting, LONGEST, type Message, type Talk, watchChat } from "./chat";
import Drawing from "./chat-drawing";
import { look } from "./chat-look";
import type { Around } from "./frame";
import { onDesk, onPhone, sorry } from "./frame-screen";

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
interface Does {
  readonly me: string | undefined;
  readonly chatting: Pick<Chatting, "retry" | "dismiss">;
}
const NOTHING = {
  ...{ "Theirs.Face.Letter": undefined, Who: undefined, "What they wrote": undefined },
  ...{ When: undefined, "Coming.Face.Letter": undefined, "My own name": undefined },
  ...{ "What I'm sending": undefined },
  ...{ "Mine.Face.Letter": undefined, "My name": undefined, "What I wrote": undefined },
  ...{ "When it went": undefined, "Refused.Face.Letter": undefined, "What didn't go": undefined },
  ...{ "Why not": undefined, Retry: undefined, Dismiss: undefined },
} as const satisfies Omit<MessageRow, "is">;
const Row = (one: Message, { me, chatting }: Does): MessageRow => {
  const { id, by, name, words, at, is, error } = one;
  const letter = letterOf(name);
  if (is === "refused") {
    return {
      ...NOTHING,
      is,
      "Refused.Face.Letter": letter,
      "What didn't go": words,
      "Why not": `Not sent: ${whyOf(error)}`,
      Retry: () => {
        chatting.retry(id);
      },
      Dismiss: () => {
        chatting.dismiss(id);
      },
    };
  }
  if (is === "on its way") {
    const coming = { "Coming.Face.Letter": letter, "My own name": name, "What I'm sending": words };
    return { ...NOTHING, is, ...coming };
  }
  if (by !== me) {
    const theirs = { "Theirs.Face.Letter": letter, Who: name, "What they wrote": words };
    return { ...NOTHING, is: "theirs", ...theirs, When: whenOf(at) };
  }
  const mine = { "Mine.Face.Letter": letter, "My name": name, "What I wrote": words };
  return { ...NOTHING, is: "mine", ...mine, "When it went": whenOf(at) };
};

/** What the list of messages shows besides them. */
function besides({ messages, older }: Talk) {
  if (messages === undefined) return "loading";
  if (messages.length === 0) return "empty";
  return older === undefined ? null : "older";
}

/** The field below them, and its button. */
function write({ around, talk, draft }: State, set: Setter<State>, send: (words: string) => void) {
  const words = draft.trim();
  const isSending = talk.messages?.some(({ is }) => is === "on its way") === true;
  const canSend = words !== "" && !isSending && !around.isLost && talk.messages !== undefined;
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
  // Whoever comes back sees at once what was there, and what they had begun to write
  let kept: Pick<State, "talk" | "draft"> = { talk: {}, draft: "" };
  let chatting: Chatting | undefined;
  /** It's the same as long as it's the same person, so that no row is made again for nothing. */
  let does: Does = {
    me: undefined,
    chatting: {
      retry: (gone) => {
        chatting?.retry(gone);
      },
      dismiss: (gone) => {
        chatting?.dismiss(gone);
      },
    },
  };

  /** What is the page's own, on a desk as on a phone. */
  function own(now: State, set: Setter<State>) {
    const { around, talk } = now;
    const { messages, older, closed, error } = talk;
    const hasFailed = error !== undefined || around.who === "too old";
    return {
      Main: closed ? "closed" : hasFailed ? "failed" : "open",
      Talk: besides(talk),
      "Load older messages":
        older === "there"
          ? () => {
              chatting?.older();
            }
          : null,
      Message: each(messages, Row, does),
      ...write(now, set, (words) => {
        chatting?.send(words);
      }),
      Closed: closed ?? null,
      "Back to Chats": here("/chats"),
      ...sorry(around, error, () => {
        chatting?.again();
      }),
    } as const;
  }

  return {
    start: () => ({ around: frame.now, ...kept }),
    follow: (set) => {
      const hear = (around: Around): void => {
        const { who } = around;
        // When somebody else signs in, the page loads anew
        if (typeof who !== "string" && chatting === undefined) {
          does = { ...does, me: who.id };
          chatting = watchChat(connection, { id, me: who.id }, (talk) => {
            kept = { ...kept, talk };
            set(() => ({ talk }));
            if (frame.now.chat !== talk.title) frame.set({ chat: talk.title });
          });
        }
        set(() => ({ around }));
      };
      const stop = frame.follow(hear);
      hear(frame.now);
      return () => {
        stop();
        chatting?.end();
        chatting = undefined;
      };
    },
    show: (now, set) => {
      const { around, draft } = now;
      kept = { ...kept, draft };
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
