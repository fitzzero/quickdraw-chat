// The page of one chat: when it begins to listen and when it ends, and what stands where on a desk and
// on a phone.
import { fill } from "@fitzzero/quickdraw-ui/draw";
import type { Screen, Setter } from "@fitzzero/quickdraw-ui/engine";
import { Resting } from "../resting";
import type { Code, Stand } from "./addresses";
import { LiveChat, type Talk } from "./chat";
import Drawing from "./chat-drawing";
import { look } from "./chat-look";
import { type Does, type Own, own } from "./chat-own";
import { type Beside, BesideChat } from "./details-screen";
import { hasRoom, onDesk, onPhone } from "./frame-screen";

interface State extends Own {
  readonly beside: Beside;
}

/** What the bar says it's called: nothing yet, or no chat at all where one can't see any. */
const nameOf = ({ title, closed, error }: Talk): string | null | undefined =>
  title ?? (closed === undefined && error === undefined ? null : undefined);

/** So many chats go on listening after somebody has left them. */
const left = new Resting(5);

/** What stands where. */
function pageOf(
  { around, talk, beside: now }: State,
  mine: ReturnType<typeof own>,
  beside: BesideChat,
  frame: Stand["frame"],
) {
  const { Details, Question } = beside.show(now, talk.title);
  // Nothing stands beside a chat that isn't there
  const isOpen = mine.Main === "open";
  const isBeside = isOpen && hasRoom(around);
  const close = (): void => {
    beside.close();
    frame.open(null);
  };
  const about = { Close: { says: "Close", onPress: close }, onClose: close, Details };
  const over = {
    Question: isOpen ? Question : null,
    "About the chat": isOpen && !isBeside && around.open === "details" ? about : null,
  };
  if (!around.isPhone) {
    const { is, ...details } = Details;
    const desk = { ...onDesk(around, frame), ...mine, ...details, Details: is, ...over };
    // Nor does anybody find a word about its members, not even unseen
    const [Body, who] = isBeside ? (["open", "Members"] as const) : [null, undefined];
    return fill(Drawing, "One chat", { ...desk, Body, "Who's here": who });
  }
  const { Main, ...inside } = mine;
  const phone = { ...onPhone(around, frame), Main: { is: Main, ...inside }, ...over };
  return fill(Drawing, "One chat phone", phone);
}

function chatScreen({ path, connection, frame, go }: Stand): Screen<State> {
  const id = path.split("/").at(-1) ?? "";
  // Whoever comes back finds what they had begun to write, and what became of what they have done
  let kept = "";
  let live: LiveChat | undefined;
  let isHere = false;
  const beside = new BesideChat({ id, connection, go }, async (title) => {
    await live?.rename(title);
  });
  let set: Setter<State> = () => undefined;
  const does: Does = {
    type: (draft) => {
      set(() => ({ draft }));
    },
    send: (words) => {
      live?.outbox.send(words);
    },
    retry: (gone) => {
      live?.outbox.retry(gone);
    },
    dismiss: (gone) => {
      live?.outbox.dismiss(gone);
    },
    older: () => {
      live?.older();
    },
    again: () => {
      live?.again();
    },
  };

  /** As soon as it's known who is here. When somebody else signs in, the page loads anew. */
  function begin(me: string): void {
    isHere = true;
    left.wake(id);
    live ??= new LiveChat(connection, { id, me });
    // Its first word changes the frame, and that leads back to `hear`
    live.start((talk) => {
      set(() => ({ talk }));
      const name = nameOf(talk);
      if (frame.now.chat !== name) frame.set({ chat: name });
    });
    beside.start(me, (now) => {
      set(() => ({ beside: now }));
    });
  }
  function leave(): void {
    isHere = false;
    live?.rest();
    beside.rest();
    frame.set({ chat: undefined });
    const end = (): void => {
      live?.end();
      beside.end();
    };
    if (live?.isWell === true) left.leave(id, end);
    else end();
  }

  return {
    start: () => ({ around: frame.now, talk: {}, draft: kept, beside: beside.now }),
    follow: (setNow) => {
      set = setNow;
      const hear = (around: State["around"]): void => {
        if (around.me !== undefined && !isHere) begin(around.me);
        // Beginning can have told the frame what the chat is called
        set(() => ({ around: frame.now }));
      };
      // Also when the same page begins once more, and has just taken the name away
      frame.set({ chat: null });
      const stop = frame.follow(hear);
      hear(frame.now);
      return () => {
        stop();
        leave();
      };
    },
    show: (now) => {
      kept = now.draft;
      return pageOf(now, own(now, does), beside, frame);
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
