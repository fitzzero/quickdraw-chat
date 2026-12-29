// What is a chat's own on its page, on a desk as on a phone: its messages, the field in which one
// writes, and what stands in their place.
import { type Fill, each } from "@fitzzero/quickdraw-ui/draw";
import { whyOf } from "../standard";
import { LONGEST, type Message, type Talk } from "./chat";
import type Drawing from "./chat-drawing";
import type { Around } from "./frame";
import { leads, sorry } from "./frame-screen";
import type { Refused } from "./outbox";

export interface Own {
  readonly around: Around;
  readonly talk: Talk;
  /** What the field says. */
  readonly draft: string;
}
/** What somebody can do there. It stays the same object, or a page would make all of its rows anew. */
export interface Does {
  readonly type: (draft: string) => void;
  /** Sends what stands in the field, as soon as that's possible. */
  readonly send: () => void;
  readonly retry: (id: string) => void;
  readonly dismiss: (id: string) => void;
  readonly older: () => void;
  /** Asks for the whole chat again. */
  readonly again: () => void;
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

/** What the list shows besides them. */
function besides({ messages, coming = [], refused = [], older }: Talk) {
  if (messages === undefined) return "loading";
  if (messages.length + coming.length + refused.length === 0) return "empty";
  return [
    ...(older === undefined ? [] : ["older" as const]),
    ...(coming.length === 0 ? [] : ["sending" as const]),
    ...(refused.length === 0 ? [] : ["not sent" as const]),
  ];
}

/** Whether what stands in the field can go right now. */
export const canSend = ({ around, talk, draft }: Own): boolean =>
  draft.trim() !== "" && !talk.isSending && !around.isLost && talk.messages !== undefined;
/** The field below them, and its button. Without a connection, it keeps what somebody has written. */
function write(now: Own, { type, send }: Does) {
  const { around, draft } = now;
  const isReady = canSend(now);
  return {
    Draft: {
      value: draft,
      onType: around.isLost
        ? null
        : (typed: string) => {
            type(typed.slice(0, LONGEST));
          },
      // When it can't go yet, it goes later
      onEnter: send,
    },
    Send: {
      is: isReady ? "ready" : "nothing to send",
      says: "Send message",
      onPress: isReady ? send : null,
    },
  } as const;
}

export function own(now: Own, does: Does) {
  const { around, talk } = now;
  const { messages, coming, refused, older, closed, error } = talk;
  const hasFailed = error !== undefined || around.who === "too old";
  return {
    Main: closed ? "closed" : hasFailed ? "failed" : "open",
    Talk: besides(talk),
    Loading: around.isSlow ? "slow" : null,
    "Load older messages": older === "there" ? does.older : null,
    Message: each(messages, Row, around.me),
    Coming: each(coming, Coming),
    Refused: each(refused, NotSent, does),
    ...write(now, does),
    Closed: closed ?? null,
    "Back to Chats": leads("/chats", around),
    ...sorry(around, error, does.again),
  } as const;
}
