// The page of one chat: when it begins to listen and when it ends, and what stands where on a desk and
// on a phone.
import { fill } from "@fitzzero/quickdraw-ui/draw";
import type { Screen, Setter } from "@fitzzero/quickdraw-ui/engine";
import { Resting } from "../resting";
import type { Code, Stand } from "./addresses";
import { LiveChat, type Talk } from "./chat";
import Drawing from "./chat-drawing";
import { look } from "./chat-look";
import { type Does, type Own, canSend, own } from "./chat-own";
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

/**
 * What somebody writes in the field, until it goes. Enter is never forgotten: when nothing can go yet, it
 * goes as soon as it can, only once, and only what stands in the field by then.
 */
class Writing {
  /** Whoever comes back finds what they had begun to write. */
  public kept = "";
  /** Somebody has pressed Enter, and it couldn't go yet. */
  private isMeant = false;

  constructor(
    private readonly set: Setter<State>,
    private readonly post: (words: string) => void,
  ) {}

  public readonly type = (draft: string): void => {
    this.set(() => ({ draft }));
    // Whoever empties the field takes it back
    if (draft.trim() === "") this.isMeant = false;
  };

  public readonly send = (): void => {
    let words = "";
    this.set((now) => {
      const [draft, isReady] = [now.draft.trim(), canSend(now)];
      this.isMeant = !isReady && draft !== "";
      words = isReady ? draft : "";
      return isReady ? { draft: "" } : {};
    });
    if (words !== "") this.post(words);
  };

  /** Something has come in, and what is meant to go may have waited for just that. */
  public take(change: Partial<State>): void {
    this.set(() => change);
    if (this.isMeant) this.send();
  }

  /** Somebody goes elsewhere, and what is meant to go doesn't wait for them. */
  public leave(): void {
    if (!this.isMeant) return;
    this.post(this.kept.trim());
    [this.kept, this.isMeant] = ["", false];
  }
}

/** What each press does. The chat isn't there before it's known who is here. */
const doesIn = ({ type, send }: Writing, live: () => LiveChat | undefined): Does => ({
  ...{ type, send },
  retry: (gone) => {
    live()?.outbox.retry(gone);
  },
  dismiss: (gone) => {
    live()?.outbox.dismiss(gone);
  },
  older: () => {
    live()?.older();
  },
  again: () => {
    live()?.again();
  },
});

function chatScreen({ path, connection, frame, go }: Stand): Screen<State> {
  const id = path.split("/").at(-1) ?? "";
  // Whoever comes back finds what became of what they have done
  let live: LiveChat | undefined;
  let isHere = false;
  const beside = new BesideChat({ id, connection, go }, async (title) => {
    await live?.rename(title);
  });
  let set: Setter<State> = () => undefined;
  const writing = new Writing(
    (change) => {
      set(change);
    },
    (words) => {
      live?.outbox.send(words);
    },
  );
  const does = doesIn(writing, () => live);

  /** As soon as it's known who is here. When somebody else signs in, the page loads anew. */
  function begin(me: string): void {
    isHere = true;
    left.wake(id);
    live ??= new LiveChat(connection, { id, me });
    // Its first word changes the frame, and that leads back to `hear`
    live.start((talk) => {
      writing.take({ talk });
      const name = nameOf(talk);
      if (frame.now.chat !== name) frame.set({ chat: name });
    });
    beside.start(me, (now) => {
      set(() => ({ beside: now }));
    });
  }
  function leave(): void {
    isHere = false;
    // Or it only begins once more, and whoever types there goes on
    if (frame.now.path !== path || frame.now.who === "nobody") {
      if (live) writing.leave();
      beside.close();
    }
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
    start: () => ({ around: frame.now, talk: {}, draft: writing.kept, beside: beside.now }),
    follow: (setNow) => {
      set = setNow;
      // While one develops, the page can begin with what another version of it had (../dev/going-on.ts)
      set(({ beside: now }) => {
        beside.now = now;
        return {};
      });
      const hear = (around: State["around"]): void => {
        if (around.me !== undefined && !isHere) begin(around.me);
        // Beginning can have told the frame what the chat is called
        writing.take({ around: frame.now });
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
      writing.kept = now.draft;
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
